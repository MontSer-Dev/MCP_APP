// Parte 8, A2 (S5, S8; ADR-002): un solo paso aplica todas las migraciones, cada esquema con su rol dueño
// (migraciones para app, identidad para identity) y nunca con el de la aplicación. Volver a ejecutarlo no
// aplica nada nuevo.
import { readdirSync } from "node:fs";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrateAll } from "../../src/persistence/migrate-all.ts";
import { identityPool, migratorPool } from "./test-database.ts";

let migrator: pg.Pool;
let identity: pg.Pool;

beforeAll(() => {
  migrator = migratorPool();
  identity = identityPool();
});

afterAll(async () => {
  await Promise.all([migrator.end(), identity.end()]);
});

const ficheros = (esquema: "app" | "identity"): string[] =>
  readdirSync(new URL(`../../migrations/${esquema}`, import.meta.url))
    .filter((f) => f.endsWith(".sql"))
    .sort();

const aplicadas = async (pool: pg.Pool, tabla: string): Promise<string[]> =>
  (await pool.query<{ name: string }>(`SELECT name FROM ${tabla} ORDER BY name`)).rows.map(
    (fila) => fila.name,
  );

describe("migrateAll", () => {
  it("deja aplicadas todas las migraciones de app y de identity, cada una con su rol", async () => {
    await migrateAll({ migrator, identity });

    expect(await aplicadas(migrator, "app.schema_migrations")).toEqual(
      expect.arrayContaining(ficheros("app")),
    );
    expect(await aplicadas(identity, "identity.schema_migrations")).toEqual(
      expect.arrayContaining(ficheros("identity")),
    );
  });

  it("una segunda ejecución no aplica nada", async () => {
    await migrateAll({ migrator, identity });

    expect(await migrateAll({ migrator, identity })).toEqual({ app: [], identity: [] });
  });
});
