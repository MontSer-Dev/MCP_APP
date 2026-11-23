// Esquema reservado de la Etapa 4 (Parte 3, aclaración V5: «el esquema de PostgreSQL reserva desde ahora
// esos campos para no migrar después») y requisitos ALIAS-001 y ALIAS-004 a nivel de base de datos.
import { readFileSync } from "node:fs";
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

// Verificador de la PR A de la Parte 8, ADV-3: si la aplicación pudiera escribir en la tabla de control de
// migraciones, podría marcar como aplicada una migración futura (de seguridad incluida) y saltársela.
describe("A4: la aplicación no toca la tabla de control de migraciones", () => {
  it("no puede insertar, actualizar ni borrar en app.schema_migrations", async () => {
    const nombre = `zz_falsa_${String(Date.now())}.sql`;

    expect(
      await codigoDeError(
        app.query("INSERT INTO app.schema_migrations (name) VALUES ($1)", [nombre]),
      ),
    ).toBe("42501");
    expect(
      await codigoDeError(app.query("UPDATE app.schema_migrations SET name = name WHERE false")),
    ).toBe("42501");
  });
});

// Verificador de la PR A de la Parte 8, ADV-1 y ADV-2: la CI crea la base de pruebas ya sin DELETE, así que
// la limpieza de permisos de las migraciones 004 y 005 no se ejercitaría nunca. Aquí se ensucian los permisos
// dentro de una transacción que se deshace al final, se ejecutan las dos migraciones y se comprueba el
// resultado: nada queda cambiado en la base compartida.
describe("A4: las migraciones 004 y 005 limpian permisos sobrantes", () => {
  it("retiran DELETE y TRUNCATE concedidos al rol de la aplicación o a PUBLIC, también por defecto", async () => {
    const sql = (fichero: string) =>
      readFileSync(new URL(`../../migrations/app/${fichero}`, import.meta.url), "utf8");
    const cliente = await migrator.connect();
    const tabla = `zz_a4_nueva_${String(Date.now())}`;
    try {
      await cliente.query("BEGIN");
      await cliente.query("GRANT DELETE, TRUNCATE ON app.tasks TO test_app");
      await cliente.query("GRANT DELETE ON app.users TO PUBLIC");
      await cliente.query("GRANT INSERT, UPDATE, DELETE ON app.schema_migrations TO test_app");
      await cliente.query(
        "ALTER DEFAULT PRIVILEGES FOR ROLE test_migrator IN SCHEMA app GRANT DELETE, TRUNCATE ON TABLES TO test_app",
      );
      await cliente.query(
        "ALTER DEFAULT PRIVILEGES FOR ROLE test_migrator IN SCHEMA app GRANT DELETE ON TABLES TO PUBLIC",
      );

      await cliente.query(sql("004-restrict-app-role.sql"));
      await cliente.query(sql("005-restrict-app-role-more.sql"));
      await cliente.query(`CREATE TABLE app.${tabla} (x int)`);

      const { rows } = await cliente.query<{ permiso: string; tiene: boolean }>(
        `SELECT permiso, has_table_privilege('test_app', tabla, permiso) AS tiene
         FROM (VALUES ('app.tasks', 'DELETE'), ('app.tasks', 'TRUNCATE'), ('app.users', 'DELETE'),
                      ('app.schema_migrations', 'INSERT'), ('app.schema_migrations', 'UPDATE'),
                      ('app.schema_migrations', 'DELETE'), ($1, 'DELETE'), ($1, 'TRUNCATE'))
              AS comprobacion (tabla, permiso)`,
        [`app.${tabla}`],
      );
      expect(rows.filter((fila) => fila.tiene)).toEqual([]);
    } finally {
      await cliente.query("ROLLBACK");
      cliente.release();
    }
  });
});
