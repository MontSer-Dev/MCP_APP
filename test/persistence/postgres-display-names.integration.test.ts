// Parte 13 (D3): directorio de nombres visibles en PostgreSQL (app.users.nombre_visible) con el rol de la
// aplicación contra la base de pruebas COMPARTIDA. Cumple el contrato común; los usuarios sintéticos son propios.
import { randomInt } from "node:crypto";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll } from "vitest";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { PostgresDisplayNames } from "../../src/persistence/postgres-display-names.ts";
import { displayNamesContract } from "./display-names-contract.ts";
import { appPool, migratorPool } from "./test-database.ts";

const MIGRATIONS = fileURLToPath(new URL("../../migrations/app", import.meta.url));

let app: pg.Pool;
let migrator: pg.Pool;

beforeAll(async () => {
  app = appPool();
  migrator = migratorPool();
  await runMigrations(migrator, MIGRATIONS, "app");
});

afterAll(async () => {
  await app.end();
  await migrator.end();
});

displayNamesContract("PostgreSQL", () =>
  Promise.resolve({
    directory: new PostgresDisplayNames(app),
    addUser: async (id, displayName) => {
      await app.query(
        "INSERT INTO app.users (tecnico_id, alias, nombre_visible) VALUES ($1, $2, $3)",
        [id, `TEC-${String(randomInt(1_000_000, 100_000_000))}`, displayName],
      );
    },
  }),
);
