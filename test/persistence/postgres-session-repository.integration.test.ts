// Parte 12, T2 y T7: repositorio de sesiones en PostgreSQL (migración 010) con el rol de la aplicación contra la
// base de pruebas COMPARTIDA con otros ficheros: todo lleva identificadores aleatorios y ningún test supone
// tablas vacías. Cumple el mismo contrato que la versión en memoria y, además, las pruebas propias del adaptador.
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { WorkSession } from "../../src/domain/sessions/session.ts";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { PostgresSessionRepository } from "../../src/persistence/postgres-session-repository.ts";
import { PostgresTaskRepository } from "../../src/persistence/postgres-task-repository.ts";
import { readAuditBy } from "./audit-changes-contract.ts";
import { sessionRepositoryContract } from "./session-repository-contract.ts";
import { appPool, migratorPool } from "./test-database.ts";

const MIGRATIONS = fileURLToPath(new URL("../../migrations/app", import.meta.url));
const T0 = new Date("2026-11-20T09:00:00.000Z");

let app: pg.Pool;
let migrator: pg.Pool;

beforeAll(async () => {
  app = appPool(20);
  migrator = migratorPool();
  await runMigrations(migrator, MIGRATIONS, "app");
});

afterAll(async () => {
  await app.end();
  await migrator.end();
});

// work_sessions.task_id referencia a app.tasks: se crea una tarea sintética para cada sesión.
async function newTaskId(): Promise<string> {
  const id = randomUUID();
  await new PostgresTaskRepository(app).insert({
    id,
    ownerId: randomUUID(),
    title: "Tarea sintética",
    description: null,
    priority: "media",
    status: "pendiente",
    dueDate: null,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
  });
  return id;
}

sessionRepositoryContract(() =>
  Promise.resolve({
    repository: new PostgresSessionRepository(app),
    newTaskId,
    auditOf: (actor) => readAuditBy(app, actor),
    // El CHECK de app.audit_changes limita `resource` a 64 caracteres: el INSERT de auditoría falla.
    eventoQueFalla: (base) => ({ ...base, resource: "x".repeat(65) }),
  }),
);

describe("PostgresSessionRepository: propio del adaptador", () => {
  function sesion(ownerId: string, taskId: string): WorkSession {
    return {
      id: randomUUID(),
      taskId,
      ownerId,
      startedAt: T0,
      endedAt: null,
      createdAt: T0,
      updatedAt: T0,
      deletedAt: null,
    };
  }

  it("guarda los instantes en UTC con precisión de milisegundo", async () => {
    const repository = new PostgresSessionRepository(app);
    const owner = randomUUID();
    const s = {
      ...sesion(owner, await newTaskId()),
      startedAt: new Date("2026-03-29T00:59:59.123Z"),
    };

    await repository.startWithinLimit(s, 2);

    const guardada = await repository.findActiveById(s.id, owner);
    expect(guardada?.startedAt.toISOString()).toBe("2026-03-29T00:59:59.123Z");
  });

  it("el índice único impide dos sesiones abiertas de la misma tarea aunque se salte el repositorio", async () => {
    const repository = new PostgresSessionRepository(app);
    const owner = randomUUID();
    const s = sesion(owner, await newTaskId());
    await repository.startWithinLimit(s, 2);

    await expect(
      app.query(
        `INSERT INTO app.work_sessions (id, task_id, owner_id, started_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $4, $4)`,
        [randomUUID(), s.taskId, owner, T0],
      ),
    ).rejects.toThrow();
  });

  it("la auditoría de sesiones usa el tipo de recurso `sesion` de la migración 010", async () => {
    const repository = new PostgresSessionRepository(app);
    const owner = randomUUID();
    const s = sesion(owner, await newTaskId());
    await repository.startWithinLimit(s, 2);

    await repository.deleteAudited(
      { ...s, deletedAt: T0, updatedAt: T0 },
      {
        occurredAt: T0,
        actor: owner,
        action: "borrar",
        resourceType: "sesion",
        resource: s.id,
        before: { taskId: s.taskId, startedAt: T0.toISOString(), endedAt: null },
        after: null,
        reason: null,
        correlation: null,
      },
    );

    const auditoria = await readAuditBy(app, owner);
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]).toMatchObject({ resourceType: "sesion", resource: s.id });
  });

  it("las consultas viajan parametrizadas y filtradas por propietario en la consulta (POL-005)", async () => {
    const repository = new PostgresSessionRepository(app);
    const owner = randomUUID();
    const otro = randomUUID();
    const s = sesion(owner, await newTaskId());
    await repository.startWithinLimit(s, 2);

    expect(await repository.findOpenByTask(s.taskId, otro)).toBeNull();
    expect(await repository.findByOwnerBetween(otro, new Date(0), new Date(4e12))).toEqual([]);
  });

  it("20 iniciaciones simultáneas del mismo técnico dejan exactamente 2 abiertas", async () => {
    const repository = new PostgresSessionRepository(app);
    const owner = randomUUID();
    const tareas = await Promise.all(Array.from({ length: 20 }, () => newTaskId()));

    const resultados = await Promise.all(
      tareas.map((taskId) => repository.startWithinLimit(sesion(owner, taskId), 2)),
    );

    expect(resultados.filter((r) => r.kind === "started")).toHaveLength(2);
    expect((await repository.findOpenByOwner(owner)).length).toBe(2);
  });

  it("correcciones simultáneas que juntas superarían 2 simultáneas: solo se aplica la que cabe", async () => {
    const repository = new PostgresSessionRepository(app);
    const owner = randomUUID();
    const hora = (h: number): Date => new Date(T0.getTime() + h * 3_600_000);
    // Una sesión cerrada de 0 a 1 h y dos abiertas a las 5 h que se moverán a las 0:30.
    const base = { ...sesion(owner, await newTaskId()), endedAt: hora(1) };
    await repository.startWithinLimit({ ...base, endedAt: null }, 2);
    await repository.close(base);
    const a = { ...sesion(owner, await newTaskId()), startedAt: hora(5) };
    const b = { ...sesion(owner, await newTaskId()), startedAt: hora(5) };
    await repository.startWithinLimit(a, 2);
    await repository.startWithinLimit(b, 2);
    const mover = (s: WorkSession): Promise<string> =>
      repository.correctWithinLimit(
        { ...s, startedAt: new Date(hora(0).getTime() + 30 * 60_000), updatedAt: hora(9) },
        {
          occurredAt: hora(9),
          actor: owner,
          action: "corregir",
          resourceType: "sesion",
          resource: s.id,
          before: { startedAt: s.startedAt.toISOString() },
          after: { startedAt: hora(0).toISOString() },
          reason: null,
          correlation: null,
        },
        2,
      );

    const resultados = await Promise.all([mover(a), mover(b)]);

    expect([...resultados].sort()).toEqual(["applied", "limit"]);
    expect(await readAuditBy(app, owner)).toHaveLength(1);
  });
});
