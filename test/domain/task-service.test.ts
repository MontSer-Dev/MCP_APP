// Pruebas del servicio de tareas del dominio (Parte 3). Cada bloque corresponde a una prueba del plan
// («Pruebas que guiarán el desarrollo») o a un refuerzo V3/V4; ver odd/tasks/parte-03-dominio-persistencia.md.
import { describe, expect, it } from "vitest";
import { type NewTaskInput } from "../../src/domain/task.ts";
import { createTaskService } from "../../src/domain/task-service.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";

const PEPE = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const ID_GENERADO = "3f8b5a2e-6c1d-4e9a-8b7f-2d4c6e8a0b1c";
const AHORA = new Date("2026-11-21T10:00:00.000Z");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function servicioDePrueba() {
  const repository = new InMemoryTaskRepository();
  const service = createTaskService({ repository, now: () => AHORA, newId: () => ID_GENERADO });
  return { repository, service };
}

describe("prueba 1: crear una tarea válida", () => {
  it("la deja pendiente, con id y fechas puestos por el sistema", async () => {
    const { service } = servicioDePrueba();

    const tarea = await service.createTask(PEPE, { title: "Comprar pan" });

    expect(tarea).toEqual({
      id: ID_GENERADO,
      ownerId: PEPE,
      title: "Comprar pan",
      description: null,
      priority: "media",
      status: "pendiente",
      dueDate: null,
      createdAt: AHORA,
      updatedAt: AHORA,
      deletedAt: null,
    });
  });

  it("guarda la tarea en el repositorio", async () => {
    const { repository, service } = servicioDePrueba();

    const tarea = await service.createTask(PEPE, { title: "Comprar pan" });

    expect(repository.snapshot()).toEqual([tarea]);
  });

  it("ignora el id, el estado, las fechas y el propietario que lleguen en la entrada", async () => {
    const { service } = servicioDePrueba();
    const entradaManipulada = {
      title: "Comprar pan",
      id: "00000000-0000-4000-8000-000000000000",
      status: "completada",
      createdAt: new Date("2000-01-01"),
      ownerId: "ffffeeee-dddd-4ccc-8bbb-aaaaaaaaaaaa",
    } as unknown as NewTaskInput;

    const tarea = await service.createTask(PEPE, entradaManipulada);

    expect(tarea).toMatchObject({
      id: ID_GENERADO,
      status: "pendiente",
      createdAt: AHORA,
      ownerId: PEPE,
    });
  });

  it("genera por defecto un id UUID y la fecha actual", async () => {
    const service = createTaskService({ repository: new InMemoryTaskRepository() });
    const antes = Date.now();

    const tarea = await service.createTask(PEPE, { title: "Comprar pan" });

    expect(tarea.id).toMatch(UUID);
    expect(tarea.createdAt.getTime()).toBeGreaterThanOrEqual(antes);
  });
});

describe("prueba 2: el título", () => {
  it.each([
    ["vacío", ""],
    ["solo con espacios", "   "],
    ["de más de 120 caracteres", "a".repeat(121)],
  ])("rechaza un título %s y no guarda nada", async (_caso, title) => {
    const { repository, service } = servicioDePrueba();

    await expect(service.createTask(PEPE, { title })).rejects.toMatchObject({
      code: "entrada_invalida",
    });
    expect(repository.snapshot()).toEqual([]);
  });

  it("acepta un título de 120 caracteres y lo guarda sin los espacios de los extremos", async () => {
    const { service } = servicioDePrueba();

    const largo = await service.createTask(PEPE, { title: "a".repeat(120) });
    const conEspacios = await service.createTask(PEPE, { title: "  Comprar pan  " });

    expect(largo.title).toHaveLength(120);
    expect(conEspacios.title).toBe("Comprar pan");
  });
});
