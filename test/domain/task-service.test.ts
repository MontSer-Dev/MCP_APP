// Pruebas del servicio de tareas del dominio (Parte 3). Cada bloque corresponde a una prueba del plan
// («Pruebas que guiarán el desarrollo») o a un refuerzo V3/V4; ver odd/tasks/parte-03-dominio-persistencia.md.
import { describe, expect, it } from "vitest";
import { type NewTaskInput } from "../../src/domain/task.ts";
import { createTaskService, type TaskActor } from "../../src/domain/task-service.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { authorize } from "../../src/security/authorization.ts";

const PEPE = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const mesAbierto = (): Promise<boolean> => Promise.resolve(true);
const tecnico = (id: string): TaskActor => ({ id, role: "tecnico" });
const ID_GENERADO = "3f8b5a2e-6c1d-4e9a-8b7f-2d4c6e8a0b1c";
const AHORA = new Date("2026-11-21T10:00:00.000Z");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function servicioDePrueba() {
  const repository = new InMemoryTaskRepository();
  const service = createTaskService({
    authorize,
    isMonthOpen: mesAbierto,
    auditChanges: new InMemoryAuditChanges(),
    repository,
    now: () => AHORA,
    newId: () => ID_GENERADO,
  });
  return { repository, service };
}

describe("prueba 1: crear una tarea válida", () => {
  it("la deja pendiente, con id y fechas puestos por el sistema", async () => {
    const { service } = servicioDePrueba();

    const tarea = await service.createTask(tecnico(PEPE), { title: "Comprar pan" });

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

    const tarea = await service.createTask(tecnico(PEPE), { title: "Comprar pan" });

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

    const tarea = await service.createTask(tecnico(PEPE), entradaManipulada);

    expect(tarea).toMatchObject({
      id: ID_GENERADO,
      status: "pendiente",
      createdAt: AHORA,
      ownerId: PEPE,
    });
  });

  it("genera por defecto un id UUID y la fecha actual", async () => {
    const service = createTaskService({
      authorize,
      isMonthOpen: mesAbierto,
      auditChanges: new InMemoryAuditChanges(),
      repository: new InMemoryTaskRepository(),
    });
    const antes = Date.now();

    const tarea = await service.createTask(tecnico(PEPE), { title: "Comprar pan" });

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

    await expect(service.createTask(tecnico(PEPE), { title })).rejects.toMatchObject({
      code: "entrada_invalida",
    });
    expect(repository.snapshot()).toEqual([]);
  });

  it("acepta un título de 120 caracteres y lo guarda sin los espacios de los extremos", async () => {
    const { service } = servicioDePrueba();

    const largo = await service.createTask(tecnico(PEPE), { title: "a".repeat(120) });
    const conEspacios = await service.createTask(tecnico(PEPE), { title: "  Comprar pan  " });

    expect(largo.title).toHaveLength(120);
    expect(conEspacios.title).toBe("Comprar pan");
  });
});

describe("prueba 3: la prioridad y el resto de campos", () => {
  it("rechaza una prioridad fuera de la lista cerrada", async () => {
    const { repository, service } = servicioDePrueba();
    const entrada = { title: "x", priority: "urgente" } as unknown as NewTaskInput;

    await expect(service.createTask(tecnico(PEPE), entrada)).rejects.toMatchObject({
      code: "entrada_invalida",
    });
    expect(repository.snapshot()).toEqual([]);
  });

  it.each(["baja", "media", "alta"] as const)("acepta la prioridad %s", async (priority) => {
    const { service } = servicioDePrueba();

    await expect(
      service.createTask(tecnico(PEPE), { title: "x", priority }),
    ).resolves.toMatchObject({
      priority,
    });
  });

  it("rechaza una descripción de más de 1000 caracteres", async () => {
    const { service } = servicioDePrueba();

    await expect(
      service.createTask(tecnico(PEPE), { title: "x", description: "a".repeat(1001) }),
    ).rejects.toMatchObject({ code: "entrada_invalida" });
  });

  it.each(["01/12/2026", "2026-13-01", "2026-02-30", "mañana"])(
    "rechaza una fecha límite que no es una fecha AAAA-MM-DD válida (%s)",
    async (dueDate) => {
      const { service } = servicioDePrueba();

      await expect(
        service.createTask(tecnico(PEPE), { title: "x", dueDate }),
      ).rejects.toMatchObject({
        code: "entrada_invalida",
      });
    },
  );

  it("acepta una fecha límite válida", async () => {
    const { service } = servicioDePrueba();

    await expect(
      service.createTask(tecnico(PEPE), { title: "x", dueDate: "2026-12-01" }),
    ).resolves.toMatchObject({ dueDate: "2026-12-01" });
  });
});

describe("prueba 4: el límite de 500 tareas", () => {
  const LUIS = "1111aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

  async function conTareas(service: ReturnType<typeof servicioDePrueba>["service"], n: number) {
    for (let i = 0; i < n; i++)
      await service.createTask(tecnico(PEPE), { title: `Tarea ${String(i)}` });
  }

  it("al llegar a 500 tareas, crear otra se rechaza y no se guarda", async () => {
    const repository = new InMemoryTaskRepository();
    const service = createTaskService({
      authorize,
      isMonthOpen: mesAbierto,
      auditChanges: new InMemoryAuditChanges(),
      repository,
      now: () => AHORA,
    });
    await conTareas(service, 500);

    await expect(service.createTask(tecnico(PEPE), { title: "La 501" })).rejects.toMatchObject({
      code: "limite_alcanzado",
    });
    expect(repository.snapshot()).toHaveLength(500);
  });

  it("el límite es por propietario: otro usuario puede seguir creando", async () => {
    const repository = new InMemoryTaskRepository();
    const service = createTaskService({
      authorize,
      isMonthOpen: mesAbierto,
      auditChanges: new InMemoryAuditChanges(),
      repository,
      now: () => AHORA,
    });
    await conTareas(service, 500);

    await expect(service.createTask(tecnico(LUIS), { title: "La de Luis" })).resolves.toMatchObject(
      {
        ownerId: LUIS,
      },
    );
  });

  it("las tareas borradas no cuentan para el límite", async () => {
    const repository = new InMemoryTaskRepository();
    const service = createTaskService({
      authorize,
      isMonthOpen: mesAbierto,
      auditChanges: new InMemoryAuditChanges(),
      repository,
      now: () => AHORA,
    });
    await conTareas(service, 499);
    const borrada = await service.createTask(tecnico(PEPE), { title: "Borrada" });
    await repository.insert({ ...borrada, deletedAt: AHORA });

    await expect(service.createTask(tecnico(PEPE), { title: "Cabe" })).resolves.toMatchObject({
      title: "Cabe",
    });
  });
});

describe("prueba 5: listar", () => {
  const LUIS = "1111aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

  async function escenario() {
    const repository = new InMemoryTaskRepository();
    const service = createTaskService({
      authorize,
      isMonthOpen: mesAbierto,
      auditChanges: new InMemoryAuditChanges(),
      repository,
      now: () => AHORA,
    });
    const pan = await service.createTask(tecnico(PEPE), { title: "Comprar pan", priority: "alta" });
    const leche = await service.createTask(tecnico(PEPE), {
      title: "Comprar leche",
      priority: "baja",
    });
    const hecha = await service.createTask(tecnico(PEPE), { title: "Hecha", priority: "alta" });
    await repository.insert({ ...hecha, status: "completada" });
    const borrada = await service.createTask(tecnico(PEPE), { title: "Borrada" });
    await repository.insert({ ...borrada, deletedAt: AHORA });
    await service.createTask(tecnico(LUIS), { title: "De Luis", priority: "alta" });
    return { service, pan, leche };
  }

  const titulos = (resultado: { tasks: readonly { title: string }[] }) =>
    resultado.tasks.map((t) => t.title).sort();

  it("devuelve solo las tareas del propietario, sin las borradas", async () => {
    const { service } = await escenario();

    const resultado = await service.listTasks(tecnico(PEPE), {});

    expect(titulos(resultado)).toEqual(["Comprar leche", "Comprar pan", "Hecha"]);
    expect(resultado.total).toBe(3);
  });

  it("aplica los filtros de estado y prioridad, juntos o por separado", async () => {
    const { service } = await escenario();

    expect(titulos(await service.listTasks(tecnico(PEPE), { status: "pendiente" }))).toEqual([
      "Comprar leche",
      "Comprar pan",
    ]);
    expect(titulos(await service.listTasks(tecnico(PEPE), { priority: "alta" }))).toEqual([
      "Comprar pan",
      "Hecha",
    ]);
    expect(
      titulos(await service.listTasks(tecnico(PEPE), { status: "pendiente", priority: "alta" })),
    ).toEqual(["Comprar pan"]);
  });

  it("devuelve como mucho 100 tareas e informa del total", async () => {
    const service = createTaskService({
      authorize,
      isMonthOpen: mesAbierto,
      auditChanges: new InMemoryAuditChanges(),
      repository: new InMemoryTaskRepository(),
    });
    for (let i = 0; i < 130; i++)
      await service.createTask(tecnico(PEPE), { title: `T${String(i)}` });

    const resultado = await service.listTasks(tecnico(PEPE), {});

    expect(resultado.tasks).toHaveLength(100);
    expect(resultado.total).toBe(130);
  });
});
