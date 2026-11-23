// Esquema reservado de la Etapa 4 (Parte 3, aclaración V5: «el esquema de PostgreSQL reserva desde ahora
// esos campos para no migrar después») y requisitos ALIAS-001 y ALIAS-004 a nivel de base de datos.
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { appPool, identityPool, migratorPool } from "./test-database.ts";

const APP_MIGRATIONS = fileURLToPath(new URL("../../migrations/app", import.meta.url));
const IDENTITY_MIGRATIONS = fileURLToPath(new URL("../../migrations/identity", import.meta.url));

let app: pg.Pool;
let migrator: pg.Pool;
let identity: pg.Pool;
// Valores únicos por ejecución: las filas de usuarios no se pueden borrar (es parte de la regla).
const marca = Date.now().toString(16).slice(-8).padStart(8, "0");
const usuario = (n: number) => `${marca}-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
// Solo cifras decimales: el formato TEC-0001 no admite letras (la marca hexadecimal sí las tiene).
const marcaDecimal = String(Date.now()).slice(-6);
const alias = (n: number) => `TEC-${marcaDecimal}${String(n)}`;

const codigoDeError = async (consulta: Promise<unknown>): Promise<string | undefined> =>
  consulta.then(
    () => undefined,
    (error: unknown) => (error as { code?: string }).code,
  );

beforeAll(async () => {
  app = appPool();
  migrator = migratorPool();
  identity = identityPool();
  await runMigrations(migrator, APP_MIGRATIONS, "app");
  await runMigrations(identity, IDENTITY_MIGRATIONS, "identity");
});

afterAll(async () => {
  await Promise.all([app.end(), migrator.end(), identity.end()]);
});

describe("ALIAS-001: alias único, irrepetible y estable", () => {
  it("rechaza un alias repetido", async () => {
    await app.query("INSERT INTO app.users (tecnico_id, alias) VALUES ($1, $2)", [
      usuario(1),
      alias(1),
    ]);

    expect(
      await codigoDeError(
        app.query("INSERT INTO app.users (tecnico_id, alias) VALUES ($1, $2)", [
          usuario(2),
          alias(1),
        ]),
      ),
    ).toBe("23505");
  });

  it("rechaza un alias que no sigue el formato TEC-0001", async () => {
    expect(
      await codigoDeError(
        app.query("INSERT INTO app.users (tecnico_id, alias) VALUES ($1, $2)", [
          usuario(3),
          "Maria",
        ]),
      ),
    ).toBe("23514");
  });

  it("no permite cambiar un alias ya asignado", async () => {
    await app.query("INSERT INTO app.users (tecnico_id, alias) VALUES ($1, $2)", [
      usuario(4),
      alias(4),
    ]);

    expect(
      await codigoDeError(
        app.query("UPDATE app.users SET alias = $2 WHERE tecnico_id = $1", [usuario(4), alias(5)]),
      ),
    ).toBe("P0001");
  });

  it("no permite borrar usuarios: un alias dado de baja nunca se reutiliza", async () => {
    await app.query("INSERT INTO app.users (tecnico_id, alias) VALUES ($1, $2)", [
      usuario(6),
      alias(6),
    ]);

    // Parte 8, A4: la aplicación ni siquiera tiene permiso de borrado (42501); el trigger sigue frenando
    // al dueño del esquema (P0001).
    expect(
      await codigoDeError(app.query("DELETE FROM app.users WHERE tecnico_id = $1", [usuario(6)])),
    ).toBe("42501");
    expect(
      await codigoDeError(
        migrator.query("DELETE FROM app.users WHERE tecnico_id = $1", [usuario(6)]),
      ),
    ).toBe("P0001");
  });

  it("reserva las columnas de la Etapa 4", async () => {
    const { rows } = await app.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'app' AND table_name = 'users' ORDER BY column_name",
    );

    expect(rows.map((r) => r.column_name)).toEqual([
      "activo",
      "alias",
      "created_at",
      "fecha_baja",
      "nombre_visible",
      "rol",
      "tecnico_id",
    ]);
  });
});

describe("ALIAS-004: tabla de correspondencias de identidad restringida", () => {
  it("el rol de la aplicación no puede leer ni escribir las correspondencias", async () => {
    expect(await codigoDeError(app.query("SELECT * FROM identity.identities"))).toBe("42501");
    expect(
      await codigoDeError(
        app.query(
          "INSERT INTO identity.identities (issuer, subject, tecnico_id) VALUES ($1, $2, $3)",
          ["https://idp.example", "sub-sintetico", usuario(7)],
        ),
      ),
    ).toBe("42501");
  });

  it("el rol de identidad sí, y un mismo emisor y subject solo se asocia una vez", async () => {
    const subject = `sub-sintetico-${marca}`;
    await identity.query(
      "INSERT INTO identity.identities (issuer, subject, tecnico_id) VALUES ($1, $2, $3)",
      ["https://idp.example", subject, usuario(8)],
    );

    expect(
      await codigoDeError(
        identity.query(
          "INSERT INTO identity.identities (issuer, subject, tecnico_id) VALUES ($1, $2, $3)",
          ["https://idp.example", subject, usuario(9)],
        ),
      ),
    ).toBe("23505");
  });
});

// Parte 8, A4 (S8; L4): el rol de la aplicación solo lee, inserta y actualiza. El borrado de tareas es
// lógico (UPDATE), así que no necesita DELETE en ninguna tabla, tampoco en las que se creen después.
describe("A4: el rol de la aplicación no borra filas", () => {
  it("no tiene permiso de DELETE sobre las tareas", async () => {
    expect(
      await codigoDeError(app.query("DELETE FROM app.tasks WHERE owner_id = $1", [usuario(7)])),
    ).toBe("42501");
  });

  it("tampoco sobre una tabla nueva que cree el rol de migraciones", async () => {
    const tabla = `zz_a4_${String(Date.now())}`;
    await migrator.query(`CREATE TABLE app.${tabla} (x int)`);
    try {
      const { rows } = await app.query<{ puede: boolean }>(
        "SELECT has_table_privilege(current_user, $1, 'DELETE') AS puede",
        [`app.${tabla}`],
      );
      expect(rows[0]?.puede).toBe(false);
    } finally {
      await migrator.query(`DROP TABLE app.${tabla}`);
    }
  });
});
