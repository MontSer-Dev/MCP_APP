// Prueba 6 del plan (abuso entre propietarios) y operaciones sobre una tarea concreta (Parte 3, C6).
// «No encontrada» en vez de «prohibida»: una tarea ajena es indistinguible de una que no existe.
import { describe, expect, it } from "vitest";
import { type Authorize } from "../../src/domain/authorization.ts";
import { createTaskService, type TaskActor } from "../../src/domain/task-service.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { authorize } from "../../src/security/authorization.ts";

const PEPE = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const mesAbierto = (): Promise<boolean> => Promise.resolve(true);
const tecnico = (id: string): TaskActor => ({ id, role: "tecnico" });
const LUIS = "1111aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const INEXISTENTE = "2222aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const AHORA = new Date("2026-11-21T10:00:00.000Z");
const DESPUES = new Date("2026-11-21T11:00:00.000Z");

async function escenario() {
  const repository = new InMemoryTaskRepository();
  let reloj = AHORA;
  const service = createTaskService({
    authorize,
    isMonthOpen: mesAbierto,
    auditChanges: new InMemoryAuditChanges(),
    repository,
    now: () => reloj,
  });
  const dePepe = await service.createTask(tecnico(PEPE), { title: "Tarea de Pepe" });
  reloj = DESPUES;
  return { repository, service, dePepe };
}

describe("prueba 6: Luis no puede tocar una tarea de Pepe", () => {
  it.each([
    [
      "leer",
      (s: Awaited<ReturnType<typeof escenario>>["service"], id: string) =>
        s.getTask(tecnico(LUIS), id),
    ],
    [
      "editar",
      (s: Awaited<ReturnType<typeof escenario>>["service"], id: string) =>
        s.editTask(tecnico(LUIS), id, { title: "Hackeada" }),
    ],
    [
      "completar",
      (s: Awaited<ReturnType<typeof escenario>>["service"], id: string) =>
        s.setStatus(tecnico(LUIS), id, "completada"),
    ],
    [
      "borrar",
      (s: Awaited<ReturnType<typeof escenario>>["service"], id: string) =>
        s.deleteTask(tecnico(LUIS), id),
    ],
  ])("al %s recibe «no encontrada» y la tarea no cambia", async (_accion, operacion) => {
    const { repository, service, dePepe } = await escenario();

    await expect(operacion(service, dePepe.id)).rejects.toMatchObject({ code: "no_encontrada" });
    expect(repository.snapshot()).toEqual([dePepe]);
  });

  it("una tarea ajena y una que no existe dan exactamente el mismo error", async () => {
    const { service, dePepe } = await escenario();

    const ajena = await service.getTask(tecnico(LUIS), dePepe.id).catch((e: unknown) => e);
    const inexistente = await service.getTask(tecnico(LUIS), INEXISTENTE).catch((e: unknown) => e);

    expect(ajena).toEqual(inexistente);
  });
});

describe("el propietario sí puede operar sobre su tarea", () => {
  it("la lee", async () => {
    const { service, dePepe } = await escenario();

    await expect(service.getTask(tecnico(PEPE), dePepe.id)).resolves.toEqual(dePepe);
  });

  it("la completa y la devuelve a pendiente, actualizando la fecha de modificación", async () => {
    const { service, dePepe } = await escenario();

    const completada = await service.setStatus(tecnico(PEPE), dePepe.id, "completada");
    const pendiente = await service.setStatus(tecnico(PEPE), dePepe.id, "pendiente");

    expect(completada).toMatchObject({ status: "completada", updatedAt: DESPUES });
    expect(pendiente).toMatchObject({ status: "pendiente" });
  });

  it("la edita con las mismas reglas que al crear; null vacía la descripción", async () => {
    const { service, dePepe } = await escenario();

    const editada = await service.editTask(tecnico(PEPE), dePepe.id, {
      title: "  Nuevo título  ",
      priority: "alta",
      description: null,
    });

    expect(editada).toMatchObject({ title: "Nuevo título", priority: "alta", description: null });
    await expect(service.editTask(tecnico(PEPE), dePepe.id, { title: "" })).rejects.toMatchObject({
      code: "entrada_invalida",
    });
    await expect(service.editTask(tecnico(PEPE), dePepe.id, {})).rejects.toMatchObject({
      code: "entrada_invalida",
    });
  });

  it("la borra de forma lógica: deja de verse, pero se conserva con la fecha de borrado", async () => {
    const { repository, service, dePepe } = await escenario();

    await service.deleteTask(tecnico(PEPE), dePepe.id);

    await expect(service.getTask(tecnico(PEPE), dePepe.id)).rejects.toMatchObject({
      code: "no_encontrada",
    });
    expect((await service.listTasks(tecnico(PEPE), {})).total).toBe(0);
    expect(repository.snapshot()).toEqual([{ ...dePepe, deletedAt: DESPUES, updatedAt: DESPUES }]);
  });
});

describe("POL-001: si la política deniega, no se toca nada", () => {
  const denyAll: Authorize = () => ({ allowed: false });

  it("no crea ni lista, y responde «no autorizado»", async () => {
    const repository = new InMemoryTaskRepository();
    const service = createTaskService({
      authorize: denyAll,
      isMonthOpen: mesAbierto,
      auditChanges: new InMemoryAuditChanges(),
      repository,
    });

    await expect(service.createTask(tecnico(PEPE), { title: "x" })).rejects.toMatchObject({
      code: "no_autorizado",
    });
    await expect(service.listTasks(tecnico(PEPE), {})).rejects.toMatchObject({
      code: "no_autorizado",
    });
    expect(repository.snapshot()).toEqual([]);
  });
});

describe("una escritura no se aplica sobre una tarea que ya no está activa (R1-001)", () => {
  // Simula la carrera: la tarea se encontró activa, pero se borra antes de guardar el cambio.
  class RepositorioConBorradoConcurrente extends InMemoryTaskRepository {
    override async findActiveById(id: string, ownerId: string) {
      const task = await super.findActiveById(id, ownerId);
      if (task !== null) await super.update({ ...task, deletedAt: DESPUES });
      return task;
    }
  }

  it("completar una tarea borrada a la vez responde «no encontrada» y no la resucita", async () => {
    const repository = new RepositorioConBorradoConcurrente();
    const service = createTaskService({
      authorize,
      isMonthOpen: mesAbierto,
      auditChanges: new InMemoryAuditChanges(),
      repository,
      now: () => AHORA,
    });
    const tarea = await service.createTask(tecnico(PEPE), { title: "Tarea" });

    await expect(service.setStatus(tecnico(PEPE), tarea.id, "completada")).rejects.toMatchObject({
      code: "no_encontrada",
    });
    expect(repository.snapshot()).toEqual([{ ...tarea, deletedAt: DESPUES }]);
  });
});
