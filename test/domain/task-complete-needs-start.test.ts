// Regla pedida por la persona responsable (cierre de la Parte 13): una tarea que nunca se ha empezado no se puede
// completar, y tampoco mientras su cronómetro sigue en marcha (primero hay que pararlo). La regla vive en el
// servicio del dominio, así que vale para «Mi trabajo», «Mis tareas» y el modelo. Devolver una tarea a pendiente
// y repetir «completada» sobre una ya completada no la exigen.
import { describe, expect, it } from "vitest";
import type { WorkSession } from "../../src/domain/sessions/session.ts";
import { createTaskService, type TaskActor } from "../../src/domain/task-service.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { InMemorySessionRepository } from "../../src/persistence/in-memory-session-repository.ts";
import { authorize } from "../../src/security/authorization.ts";

const PEPE = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const tecnico: TaskActor = { id: PEPE, role: "tecnico" };
const AHORA = new Date("2026-11-27T10:00:00.000Z");
let contador = 0;
const nuevoId = (): string => `00000000-0000-4000-8000-${String(++contador).padStart(12, "0")}`;

function escenario(conSesiones = true) {
  const sessions = new InMemorySessionRepository();
  const service = createTaskService({
    authorize,
    isMonthOpen: () => Promise.resolve(true),
    repository: new InMemoryTaskRepository(),
    ...(conSesiones ? { sessions } : {}),
    now: () => AHORA,
    newId: nuevoId,
  });
  return { sessions, service };
}

function sesion(taskId: string, over: Partial<WorkSession> = {}): WorkSession {
  return {
    id: nuevoId(),
    taskId,
    ownerId: PEPE,
    startedAt: new Date("2026-11-27T08:00:00.000Z"),
    endedAt: null,
    createdAt: AHORA,
    updatedAt: AHORA,
    deletedAt: null,
    ...over,
  };
}

const crear = (service: ReturnType<typeof escenario>["service"]) =>
  service.createTask(tecnico, {
    title: "Revisión de red",
    priority: "media",
    dueDate: "2026-12-01",
  });

describe("completar exige haber empezado la tarea", () => {
  it("una tarea sin ninguna sesión no se completa y queda pendiente", async () => {
    const { service } = escenario();
    const tarea = await crear(service);

    await expect(service.setStatus(tecnico, tarea.id, "completada")).rejects.toMatchObject({
      code: "entrada_invalida",
      message: "Empieza la tarea antes de completarla.",
    });
    expect((await service.getTask(tecnico, tarea.id)).status).toBe("pendiente");
  });

  it("con una sesión cerrada se completa", async () => {
    const { service, sessions } = escenario();
    const tarea = await crear(service);
    const abierta = sesion(tarea.id);
    await sessions.startWithinLimit(abierta, 2);
    await sessions.close({ ...abierta, endedAt: new Date("2026-11-27T09:00:00.000Z") });

    const completada = await service.setStatus(tecnico, tarea.id, "completada");

    expect(completada.status).toBe("completada");
  });

  it("con el cronómetro en marcha no se completa: primero hay que pararlo", async () => {
    const { service, sessions } = escenario();
    const tarea = await crear(service);
    await sessions.startWithinLimit(sesion(tarea.id), 2);

    await expect(service.setStatus(tecnico, tarea.id, "completada")).rejects.toMatchObject({
      code: "entrada_invalida",
      message: "Para el cronómetro antes de completar la tarea.",
    });
  });

  it("una sesión anulada no cuenta como haberla empezado", async () => {
    const { service, sessions } = escenario();
    const tarea = await crear(service);
    const anulada = sesion(tarea.id, {
      endedAt: new Date("2026-11-27T09:00:00.000Z"),
      deletedAt: AHORA,
    });
    await sessions.startWithinLimit({ ...anulada, endedAt: null, deletedAt: null }, 2);
    await sessions.deleteAudited(anulada, {
      occurredAt: AHORA,
      actor: PEPE,
      action: "borrar",
      resourceType: "sesion",
      resource: anulada.id,
      before: null,
      after: null,
      reason: null,
      correlation: null,
    });

    await expect(service.setStatus(tecnico, tarea.id, "completada")).rejects.toMatchObject({
      message: "Empieza la tarea antes de completarla.",
    });
  });

  it("devolver una tarea completada a pendiente no exige sesiones", async () => {
    const { service, sessions } = escenario();
    const tarea = await crear(service);
    const abierta = sesion(tarea.id);
    await sessions.startWithinLimit(abierta, 2);
    await sessions.close({ ...abierta, endedAt: new Date("2026-11-27T09:00:00.000Z") });
    await service.setStatus(tecnico, tarea.id, "completada");

    const reabierta = await service.setStatus(tecnico, tarea.id, "pendiente");

    expect(reabierta.status).toBe("pendiente");
  });

  it("repetir «completada» sobre una tarea ya completada no falla (idempotente)", async () => {
    const { service, sessions } = escenario();
    const tarea = await crear(service);
    const abierta = sesion(tarea.id);
    await sessions.startWithinLimit(abierta, 2);
    await sessions.close({ ...abierta, endedAt: new Date("2026-11-27T09:00:00.000Z") });
    await service.setStatus(tecnico, tarea.id, "completada");

    const otraVez = await service.setStatus(tecnico, tarea.id, "completada");

    expect(otraVez.status).toBe("completada");
  });

  it("sin repositorio de sesiones configurado la regla no se aplica (pruebas del dominio)", async () => {
    const { service } = escenario(false);
    const tarea = await crear(service);

    expect((await service.setStatus(tecnico, tarea.id, "completada")).status).toBe("completada");
  });
});
