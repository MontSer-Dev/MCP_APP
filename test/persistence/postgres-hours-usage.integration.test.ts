// Parte 12, S10: HoursUsage en PostgreSQL (migración 010) con el rol de la aplicación contra la base de pruebas
// COMPARTIDA: identificadores aleatorios y consultas acotadas a datos propios. Cumple el contrato común.
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { WorkSession } from "../../src/domain/sessions/session.ts";
import { runMigrations } from "../../src/persistence/migrations.ts";
import {
  PostgresHoursUsage,
  PostgresTechnicianDirectory,
} from "../../src/persistence/postgres-hours-usage.ts";
import { PostgresTaskRepository } from "../../src/persistence/postgres-task-repository.ts";
import { hoursUsageContract, newSession, newTask } from "./hours-usage-contract.ts";
import { appPool, migratorPool } from "./test-database.ts";

const MIGRATIONS = fileURLToPath(new URL("../../migrations/app", import.meta.url));
const NOW = new Date("2026-11-20T09:00:00.000Z");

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

// Catálogo sintético por SQL: el rol de migraciones puede insertar y nada depende de otros ficheros.
async function seedCatalog() {
  const ids = {
    clientId: randomUUID(),
    subclientId: randomUUID(),
    projectId: randomUUID(),
    blockId: randomUUID(),
    budgetId: randomUUID(),
  };
  const name = `s-${ids.clientId}`;
  await migrator.query(
    "INSERT INTO app.clients (id, name, normalized_name, created_at, updated_at) VALUES ($1, $2, $2, $3, $3)",
    [ids.clientId, name, NOW],
  );
  await migrator.query(
    "INSERT INTO app.subclients (id, client_id, name, normalized_name, created_at, updated_at) VALUES ($1, $2, $3, $3, $4, $4)",
    [ids.subclientId, ids.clientId, name, NOW],
  );
  await migrator.query(
    "INSERT INTO app.projects (id, name, normalized_name, client_id, status, created_at, updated_at) VALUES ($1, $2, $2, $3, 'abierto', $4, $4)",
    [ids.projectId, name, ids.clientId, NOW],
  );
  await migrator.query(
    "INSERT INTO app.blocks (id, department, normalized_department, name, normalized_name, created_at, updated_at) VALUES ($1, $2, $2, $2, $2, $3, $3)",
    [ids.blockId, name, NOW],
  );
  await migrator.query(
    "INSERT INTO app.budgets (id, number, normalized_number, client_id, project_id, status, created_at, updated_at) VALUES ($1, $2, $2, $3, $4, 'abierto', $5, $5)",
    [ids.budgetId, name.slice(0, 40), ids.clientId, ids.projectId, NOW],
  );
  return ids;
}

async function insertSession(s: WorkSession): Promise<void> {
  await app.query(
    "INSERT INTO app.work_sessions (id, task_id, owner_id, started_at, ended_at, created_at, updated_at, deleted_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
    [s.id, s.taskId, s.ownerId, s.startedAt, s.endedAt, s.createdAt, s.updatedAt, s.deletedAt],
  );
}

hoursUsageContract("PostgreSQL", () =>
  Promise.resolve({
    usage: new PostgresHoursUsage(app),
    newCatalog: seedCatalog,
    addTask: (task) => new PostgresTaskRepository(app).insert(task),
    addSession: insertSession,
  }),
);

describe("PostgresTechnicianDirectory", () => {
  it("lista a los técnicos con sesiones no anuladas (acotado a los de la prueba)", async () => {
    const tasks = new PostgresTaskRepository(app);
    const activo = randomUUID();
    const anulado = randomUUID();
    for (const [owner, deletedAt] of [
      [activo, null],
      [anulado, NOW],
    ] as const) {
      const task = newTask(owner);
      await tasks.insert(task);
      await insertSession(newSession(task, { deletedAt }));
    }
    const ids = await new PostgresTechnicianDirectory(app).listTechnicianIds();
    expect(ids).toContain(activo);
    expect(ids).not.toContain(anulado);
  });
});
