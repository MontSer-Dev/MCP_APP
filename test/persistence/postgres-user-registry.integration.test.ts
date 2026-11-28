// Cierre de la Parte 13: registro de usuarios en PostgreSQL (app.users) con el rol de la aplicación, contra la
// base de pruebas COMPARTIDA con otros ficheros. Cumple el mismo contrato que la versión en memoria.
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll } from "vitest";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { PostgresUserRegistry } from "../../src/persistence/postgres-user-registry.ts";
import { appPool, migratorPool } from "./test-database.ts";
import { userRegistryContract } from "./user-registry-contract.ts";

const MIGRATIONS = fileURLToPath(new URL("../../migrations/app", import.meta.url));

let app: pg.Pool;
let migrator: pg.Pool;

beforeAll(async () => {
  app = appPool(10);
  migrator = migratorPool();
  await runMigrations(migrator, MIGRATIONS, "app");
});

afterAll(async () => {
  await app.end();
  await migrator.end();
});

userRegistryContract(() => Promise.resolve(new PostgresUserRegistry(app)));
