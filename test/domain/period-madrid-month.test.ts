// Parte 12, H1: el mes de un periodo es el de Europe/Madrid, igual para el cierre de sesiones, para iniciar,
// parar, corregir y anular sesiones y para las tareas de la Parte 10 (`isMonthOpen`). Antes se calculaba en UTC y
// una sesión iniciada a las 00:30 del día 1 en Madrid (23:30 UTC del último día) quedaba en el mes anterior para
// unos y en el siguiente para otros. Datos sintéticos y repositorios en memoria.
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { monthOf } from "../../src/domain/period.ts";
import { createPeriodService } from "../../src/domain/period-service.ts";
import { createSessionService } from "../../src/domain/sessions/session-service.ts";
import type { Task } from "../../src/domain/task.ts";
import { createTaskService } from "../../src/domain/task-service.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryPeriodRepository } from "../../src/persistence/in-memory-period-repository.ts";
import { InMemorySessionRepository } from "../../src/persistence/in-memory-session-repository.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { authorize } from "../../src/security/authorization.ts";

const utc = (y: number, mo: number, d: number, h = 0, mi = 0, s = 0, ms = 0): Date =>
  new Date(Date.UTC(y, mo - 1, d, h, mi, s, ms));
const admin = { id: randomUUID(), role: "administracion" } as const;
const tecnico = { id: randomUUID(), role: "tecnico" } as const;

function mundo(inicial: Date) {
  const reloj = { ahora: inicial };
  const audit = new InMemoryAuditChanges();
  const sessions = new InMemorySessionRepository(audit);
  const tasks = new InMemoryTaskRepository(audit);
  const periods = new InMemoryPeriodRepository(audit, sessions);
  const periodService = createPeriodService({
    authorizer: authorize,
    repository: periods,
    now: () => reloj.ahora,
  });
  const sessionService = createSessionService({
    authorize,
    isMonthOpen: (date) => periodService.isOpenFor(date),
    sessions,
    tasks,
    now: () => reloj.ahora,
  });
  const taskService = createTaskService({
    authorize,
    isMonthOpen: (date) => periodService.isOpenFor(date),
    repository: tasks,
    now: () => reloj.ahora,
  });
  async function tarea(): Promise<Task> {
    const task: Task = {
      id: randomUUID(),
      ownerId: tecnico.id,
      title: "Tarea sintética",
      description: null,
      priority: "media",
      status: "pendiente",
      dueDate: null,
      createdAt: utc(2026, 1, 5),
      updatedAt: utc(2026, 1, 5),
      deletedAt: null,
    };
    await tasks.insert(task);
    return task;
  }
  return { reloj, sessions, periodService, sessionService, taskService, tarea };
}

describe("monthOf: el mes es el de Europe/Madrid", () => {
  it("las 23:30 UTC del último día de octubre ya son noviembre en Madrid (UTC+1)", () => {
    expect(monthOf(utc(2026, 10, 31, 23, 30))).toBe("2026-11-01");
  });

  it("verano (UTC+2): 22:00 UTC del 31 de agosto ya es septiembre; 21:59 UTC todavía es agosto", () => {
    expect(monthOf(utc(2026, 8, 31, 22, 0))).toBe("2026-09-01");
    expect(monthOf(utc(2026, 8, 31, 21, 59, 59, 999))).toBe("2026-08-01");
  });

  it("cambio de hora de octubre: el límite de noviembre es 23:00 UTC del 31 de octubre", () => {
    expect(monthOf(utc(2026, 10, 31, 22, 59, 59, 999))).toBe("2026-10-01");
    expect(monthOf(utc(2026, 10, 31, 23, 0))).toBe("2026-11-01");
  });

  it("cambio de hora de marzo: el límite de abril es 22:00 UTC del 31 de marzo", () => {
    expect(monthOf(utc(2026, 3, 31, 21, 59, 59, 999))).toBe("2026-03-01");
    expect(monthOf(utc(2026, 3, 31, 22, 0))).toBe("2026-04-01");
    // Y el de marzo es 23:00 UTC del 28 de febrero (todavía UTC+1).
    expect(monthOf(utc(2026, 2, 28, 22, 59, 59, 999))).toBe("2026-02-01");
    expect(monthOf(utc(2026, 2, 28, 23, 0))).toBe("2026-03-01");
  });
});

describe("H1: reproducción exacta del verificador", () => {
  it("sesión iniciada 2026-10-31 23:30Z (00:30 del 1 de noviembre en Madrid): al cerrar octubre no se cierra y el técnico aún puede pararla", async () => {
    const w = mundo(utc(2026, 10, 31, 23, 30));
    const task = await w.tarea();
    const iniciada = await w.sessionService.start(tecnico, { taskId: task.id });

    w.reloj.ahora = utc(2026, 11, 2, 9);
    const cierre = await w.periodService.closeMonth(admin, "2026-10-01");

    expect(cierre).toEqual({ closedSessions: 0 }); // es una sesión de noviembre
    // Noviembre sigue abierto: el técnico puede parar, y también corregir y anular.
    const parada = await w.sessionService.stop(tecnico, { taskId: task.id });
    expect(parada.id).toBe(iniciada.id);
    expect(parada.endedAt).not.toBeNull();
    await expect(
      w.sessionService.correct(tecnico, iniciada.id, { endedAt: utc(2026, 11, 1, 0, 45) }),
    ).resolves.toBeDefined();
  });

  it("inverso: con septiembre cerrado se puede iniciar a las 00:30 de Madrid del 1 de octubre", async () => {
    const w = mundo(utc(2026, 9, 30, 22, 30)); // 00:30 del 1 de octubre en Madrid (UTC+2)
    await w.periodService.closeMonth(admin, "2026-09-01");
    const task = await w.tarea();
    const s = await w.sessionService.start(tecnico, { taskId: task.id });
    expect(s.endedAt).toBeNull();
  });

  it("con noviembre cerrado no se puede iniciar a las 23:30 UTC del 31 de octubre (ya es noviembre en Madrid)", async () => {
    const w = mundo(utc(2026, 10, 31, 23, 30));
    await w.periodService.closeMonth(admin, "2026-11-01");
    const task = await w.tarea();
    await expect(w.sessionService.start(tecnico, { taskId: task.id })).rejects.toMatchObject({
      code: "no_autorizado",
    });
  });
});

describe("tareas de la Parte 10: crear entre las 22:00 y las 24:00 UTC del último día del mes", () => {
  it("a las 23:30 UTC del 31 de octubre (noviembre en Madrid): con octubre cerrado se crea; con noviembre cerrado, no", async () => {
    const abierto = mundo(utc(2026, 10, 31, 23, 30));
    await abierto.periodService.closeMonth(admin, "2026-10-01");
    const creada = await abierto.taskService.createTask(tecnico, { title: "Nueva" });
    expect(creada.createdAt.toISOString()).toBe(utc(2026, 10, 31, 23, 30).toISOString());

    const cerrado = mundo(utc(2026, 10, 31, 23, 30));
    await cerrado.periodService.closeMonth(admin, "2026-11-01");
    await expect(cerrado.taskService.createTask(tecnico, { title: "Nueva" })).rejects.toMatchObject(
      { code: "no_autorizado" },
    );
  });

  it("a las 21:30 UTC del 31 de octubre (todavía octubre, 22:30 en Madrid): con octubre cerrado no se crea", async () => {
    const w = mundo(utc(2026, 10, 31, 21, 30));
    await w.periodService.closeMonth(admin, "2026-10-01");
    await expect(w.taskService.createTask(tecnico, { title: "Nueva" })).rejects.toMatchObject({
      code: "no_autorizado",
    });
  });

  it("marzo, a las 22:30 UTC del 31 (abril en Madrid, UTC+2): con marzo cerrado se crea", async () => {
    const w = mundo(utc(2026, 3, 31, 22, 30));
    await w.periodService.closeMonth(admin, "2026-03-01");
    await expect(w.taskService.createTask(tecnico, { title: "Nueva" })).resolves.toBeDefined();
  });
});
