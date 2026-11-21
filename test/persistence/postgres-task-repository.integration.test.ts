// Batería de contrato contra PostgreSQL (prueba 8 del plan). El repositorio usa el rol de la aplicación
// (solo datos); el esquema lo crea la herramienta de migraciones con el rol de migraciones (ADR-002).
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll } from "vitest";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { PostgresTaskRepository } from "../../src/persistence/postgres-task-repository.ts";
import { CONTRACT_OWNERS, describeTaskRepositoryContract } from "./task-repository-contract.ts";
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

describeTaskRepositoryContract("PostgreSQL", async () => {
  await migrator.query("DELETE FROM app.tasks WHERE owner_id = ANY($1::uuid[])", [CONTRACT_OWNERS]);
  return new PostgresTaskRepository(app);
});
