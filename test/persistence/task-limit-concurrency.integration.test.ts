// C12 (refuerzo V3: «garantías transaccionales de operaciones de escritura»; aviso R3-001 de la revisión
// de la PR A): el límite de 500 tareas aguanta altas simultáneas contra PostgreSQL real.
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Task } from "../../src/domain/task.ts";
import { type TaskRepository } from "../../src/domain/task-repository.ts";
import { createTaskService } from "../../src/domain/task-service.ts";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { PostgresTaskRepository } from "../../src/persistence/postgres-task-repository.ts";
import { authorize } from "../../src/security/authorization.ts";
import { appPool, migratorPool } from "./test-database.ts";

const MIGRATIONS = fileURLToPath(new URL("../../migrations/app", import.meta.url));
// Propietario propio de este fichero: no coincide con los de otras pruebas de integración.
const CARLA = "7777aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const SIMULTANEAS = 10;

let app: pg.Pool;

// Simula la latencia de una red real entre contar y escribir: así las altas simultáneas se solapan de
// verdad y la carrera aparece siempre, no solo cuando los tiempos acompañan.
function conLatenciaTrasContar(repo: TaskRepository): TaskRepository {
  return {
    insert: (t) => repo.insert(t),
    insertWithinLimit: (t, max) => repo.insertWithinLimit(t, max),
    update: (t) => repo.update(t),
    updateAudited: (t, event) => repo.updateAudited(t, event),
    findActiveById: (id, owner) => repo.findActiveById(id, owner),
    findActiveByOwner: (owner, filters, limit) => repo.findActiveByOwner(owner, filters, limit),
    findByIds: (ids) => repo.findByIds(ids),
    summarizeActive: (hoy) => repo.summarizeActive(hoy),
    findActiveVisibleById: (id, visible) => repo.findActiveVisibleById(id, visible),
    findActiveVisible: (visible, filters, limit) => repo.findActiveVisible(visible, filters, limit),
    countActiveByOwner: async (owner) => {
      const count = await repo.countActiveByOwner(owner);
      await new Promise((resolve) => setTimeout(resolve, 50));
      return count;
    },
  };
}
let migrator: pg.Pool;

function tarea(n: number): Task {
  const fecha = new Date(Date.UTC(2026, 10, 21, 10, 0, 0, n));
  return {
    id: `7f8b5a2e-6c1d-4e9a-8b7f-${n.toString(16).padStart(12, "0")}`,
    ownerId: CARLA,
    title: `Tarea ${String(n)}`,
    description: null,
    priority: "media",
    status: "pendiente",
    dueDate: null,
    createdAt: fecha,
    updatedAt: fecha,
    deletedAt: null,
  };
}

beforeAll(async () => {
  app = appPool(SIMULTANEAS + 2);
  migrator = migratorPool();
  await runMigrations(migrator, MIGRATIONS, "app");
});

afterAll(async () => {
  await app.end();
  await migrator.end();
});

beforeEach(async () => {
  await migrator.query("DELETE FROM app.tasks WHERE owner_id = $1", [CARLA]);
  const repo = new PostgresTaskRepository(app);
  for (let n = 1; n <= 499; n++) await repo.insert(tarea(n));
});

describe("C12: el límite de 500 tareas con altas simultáneas", () => {
  it(`con 499 tareas, de ${String(SIMULTANEAS)} altas a la vez solo entra una`, async () => {
    // Abre de antemano las conexiones del pool, para que ninguna alta tenga que esperar a conectarse.
    await Promise.all(
      Array.from({ length: SIMULTANEAS }, () => app.query("SELECT pg_sleep(0.02)")),
    );
    const service = createTaskService({
      authorize,
      isMonthOpen: () => Promise.resolve(true),
      repository: conLatenciaTrasContar(new PostgresTaskRepository(app)),
    });

    const resultados = await Promise.allSettled(
      Array.from({ length: SIMULTANEAS }, (_, i) =>
        service.createTask({ id: CARLA, role: "tecnico" }, { title: `Simultánea ${String(i)}` }),
      ),
    );

    const creadas = resultados.filter((r) => r.status === "fulfilled");
    const rechazadas = resultados.filter(
      (r) => r.status === "rejected" && (r.reason as { code?: string }).code === "limite_alcanzado",
    );
    expect(creadas).toHaveLength(1);
    expect(rechazadas).toHaveLength(SIMULTANEAS - 1);
    const { rows } = await migrator.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM app.tasks WHERE owner_id = $1 AND deleted_at IS NULL",
      [CARLA],
    );
    expect(rows[0]?.count).toBe(500);
  });
});
