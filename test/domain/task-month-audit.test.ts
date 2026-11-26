// Parte 10, T7 (S2, S4, S8.3 a S8.5): el servicio de tareas pasa por la función de autorización de cuatro
// roles. Solo el técnico escribe tareas (D8); con el mes cerrado nadie las modifica (D11) y el mes que cuenta
// es el de `createdAt` de la tarea (L10); cada corrección y cada borrado dejan auditoría con valor anterior y
// nuevo. Se usa la función real (`authorize`, importada solo desde la prueba) y el servicio de periodos real
// con repositorio en memoria: no se reimplementa ningún permiso aquí. Datos sintéticos.
import { describe, expect, it } from "vitest";
import type { AuditChangeLog } from "../../src/domain/audit-changes.ts";
import type { Role } from "../../src/domain/authorization.ts";
import { monthOf } from "../../src/domain/period.ts";
import { createPeriodService } from "../../src/domain/period-service.ts";
import type { Task } from "../../src/domain/task.ts";
import { createTaskService, type TaskActor } from "../../src/domain/task-service.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryPeriodRepository } from "../../src/persistence/in-memory-period-repository.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { authorize } from "../../src/security/authorization.ts";

const TECNICO_ID = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const OTRO_ID = "1111aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const ADMIN_ID = "2222aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const AHORA = new Date("2026-11-21T10:00:00.000Z");
const MES_ACTUAL = "2026-11-01";
const OCTUBRE = new Date("2026-10-15T09:00:00.000Z");

const tecnico: TaskActor = { id: TECNICO_ID, role: "tecnico" };
const admin = { id: ADMIN_ID, role: "administracion" } as const;

// S9: el repositorio recibe el registro de auditoría y hace el cambio y su registro en una sola operación.
// `auditoriaFalsa` sustituye ese registro para forzar el fallo del segundo paso.
function escenario(auditoriaFalsa?: AuditChangeLog) {
  const memoria = new InMemoryAuditChanges();
  const repository = new InMemoryTaskRepository(auditoriaFalsa ?? memoria);
  const periods = new InMemoryPeriodRepository(auditoriaFalsa ?? memoria);
  // El servicio de periodos es el mismo que usa index.ts para saber si un mes está abierto.
  const periodService = createPeriodService({
    authorizer: authorize,
    repository: periods,
    now: () => AHORA,
  });
  const service = createTaskService({
    authorize,
    isMonthOpen: (date) => periodService.isOpenFor(date),
    repository,
    now: () => AHORA,
  });
  return { repository, periodService, service, eventos: () => memoria.events() };
}

// Una tarea del técnico creada en otro mes, insertada directamente (el servicio siempre crea en «ahora»).
function tareaDeOctubre(): Task {
  return {
    id: "3333aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    ownerId: TECNICO_ID,
    title: "Tarea de octubre",
    description: null,
    priority: "media",
    status: "pendiente",
    dueDate: null,
    createdAt: OCTUBRE,
    updatedAt: OCTUBRE,
    deletedAt: null,
  };
}

describe("S4: los roles distintos del técnico no escriben tareas por ninguna operación", () => {
  const SIN_ESCRITURA: readonly (Role | null)[] = [
    "responsable",
    "administracion",
    "direccion",
    null,
  ];

  it.each(SIN_ESCRITURA)(
    "el rol %s recibe no_autorizado al crear, editar, completar y borrar, y no cambia nada",
    async (role) => {
      const { repository, service, eventos } = escenario();
      const propia = await service.createTask(tecnico, { title: "Tarea del técnico" });
      const antes = repository.snapshot();
      const actor: TaskActor = { id: TECNICO_ID, role };

      const intentos = [
        service.createTask(actor, { title: "Intrusa" }),
        service.editTask(actor, propia.id, { title: "Hackeada" }),
        service.setStatus(actor, propia.id, "completada"),
        service.checkDelete(actor, propia.id),
        service.deleteTask(actor, propia.id),
      ];

      for (const intento of intentos) {
        await expect(intento).rejects.toMatchObject({ code: "no_autorizado" });
      }
      expect(repository.snapshot()).toEqual(antes);
      expect(eventos()).toEqual([]);
    },
  );

  it("sin rol tampoco se lee nada", async () => {
    const { service } = escenario();
    const sinRol: TaskActor = { id: TECNICO_ID, role: null };

    await expect(service.listTasks(sinRol, {})).rejects.toMatchObject({ code: "no_autorizado" });
    await expect(service.getTask(sinRol, "x")).rejects.toMatchObject({ code: "no_autorizado" });
  });
});

describe("S8.3: estas herramientas son «mis tareas»: el ámbito amplio de la función no se usa", () => {
  it.each(["responsable", "administracion", "direccion"] as const)(
    "el rol %s, aunque pueda ver más, solo lista y lee sus propias tareas",
    async (role) => {
      const { service } = escenario();
      const delTecnico = await service.createTask(tecnico, { title: "Tarea del técnico" });
      const actor: TaskActor = { id: OTRO_ID, role };

      expect((await service.listTasks(actor, {})).total).toBe(0);
      await expect(service.getTask(actor, delTecnico.id)).rejects.toMatchObject({
        code: "no_encontrada",
      });
    },
  );
});

describe("D11: con el mes cerrado nadie modifica tareas", () => {
  it("el técnico no crea, edita, completa ni borra con el mes cerrado, y la tarea no cambia", async () => {
    const { repository, periodService, service, eventos } = escenario();
    const propia = await service.createTask(tecnico, { title: "Tarea del técnico" });
    await periodService.closeMonth(admin, MES_ACTUAL);
    const antes = repository.snapshot();
    const eventosAntes = eventos().length;

    const intentos = [
      service.createTask(tecnico, { title: "Nueva" }),
      service.editTask(tecnico, propia.id, { title: "Cambiada" }),
      service.setStatus(tecnico, propia.id, "completada"),
      service.checkDelete(tecnico, propia.id),
      service.deleteTask(tecnico, propia.id),
    ];

    for (const intento of intentos) {
      await expect(intento).rejects.toMatchObject({ code: "no_autorizado" });
    }
    expect(repository.snapshot()).toEqual(antes);
    expect(eventos()).toHaveLength(eventosAntes);
  });

  it("con el mes cerrado se sigue leyendo", async () => {
    const { periodService, service } = escenario();
    const propia = await service.createTask(tecnico, { title: "Tarea del técnico" });
    await periodService.closeMonth(admin, MES_ACTUAL);

    await expect(service.getTask(tecnico, propia.id)).resolves.toEqual(propia);
    expect((await service.listTasks(tecnico, {})).total).toBe(1);
  });

  it("con el mes abierto, el técnico escribe; tras cerrar y reabrir, vuelve a poder", async () => {
    const { periodService, service } = escenario();
    const propia = await service.createTask(tecnico, { title: "Tarea del técnico" });
    await periodService.closeMonth(admin, MES_ACTUAL);
    await expect(service.editTask(tecnico, propia.id, { title: "Cerrado" })).rejects.toMatchObject({
      code: "no_autorizado",
    });

    await periodService.reopenMonth(admin, MES_ACTUAL);

    await expect(
      service.editTask(tecnico, propia.id, { title: "Reabierto" }),
    ).resolves.toMatchObject({ title: "Reabierto" });
  });

  it("el mes que cuenta es el de createdAt de la tarea, no el de hoy", async () => {
    const { repository, periodService, service } = escenario();
    const vieja = tareaDeOctubre();
    await repository.insert(vieja);
    await periodService.closeMonth(admin, monthOf(OCTUBRE));

    await expect(service.editTask(tecnico, vieja.id, { title: "Tarde" })).rejects.toMatchObject({
      code: "no_autorizado",
    });
    await expect(service.deleteTask(tecnico, vieja.id)).rejects.toMatchObject({
      code: "no_autorizado",
    });
    // El mes actual sigue abierto: crear funciona.
    await expect(service.createTask(tecnico, { title: "De noviembre" })).resolves.toMatchObject({
      title: "De noviembre",
    });
    expect(repository.snapshot().find((t) => t.id === vieja.id)).toEqual(vieja);
  });
});

describe("S4: cada corrección y cada borrado dejan auditoría con valor anterior y nuevo", () => {
  it("editar registra «corregir» con solo los campos que cambian, antes y después", async () => {
    const { service, eventos } = escenario();
    const propia = await service.createTask(tecnico, { title: "Antes", priority: "baja" });

    await service.editTask(tecnico, propia.id, { title: "Después" });

    expect(eventos()).toEqual([
      {
        occurredAt: AHORA,
        actor: TECNICO_ID,
        action: "corregir",
        resourceType: "tarea",
        resource: propia.id,
        before: { title: "Antes" },
        after: { title: "Después" },
        reason: null,
        correlation: null,
      },
    ]);
  });

  it("completar registra «corregir» con el estado anterior y el nuevo", async () => {
    const { service, eventos } = escenario();
    const propia = await service.createTask(tecnico, { title: "Tarea" });

    await service.setStatus(tecnico, propia.id, "completada");

    expect(eventos()).toMatchObject([
      {
        actor: TECNICO_ID,
        action: "corregir",
        resourceType: "tarea",
        resource: propia.id,
        before: { status: "pendiente" },
        after: { status: "completada" },
      },
    ]);
  });

  it("si la corrección no cambia nada, no se registra", async () => {
    const { service, eventos } = escenario();
    const propia = await service.createTask(tecnico, { title: "Tarea" });

    await service.setStatus(tecnico, propia.id, "pendiente");
    await service.editTask(tecnico, propia.id, { title: "Tarea" });

    expect(eventos()).toEqual([]);
  });

  it("crear y leer no registran cambios", async () => {
    const { service, eventos } = escenario();
    const propia = await service.createTask(tecnico, { title: "Tarea" });

    await service.getTask(tecnico, propia.id);
    await service.listTasks(tecnico, {});

    expect(eventos()).toEqual([]);
  });

  it("borrar registra «borrar» con los valores anteriores y ninguno nuevo", async () => {
    const { service, eventos } = escenario();
    const propia = await service.createTask(tecnico, {
      title: "Para borrar",
      priority: "alta",
      dueDate: "2026-12-01",
    });

    await service.deleteTask(tecnico, propia.id);

    expect(eventos()).toEqual([
      {
        occurredAt: AHORA,
        actor: TECNICO_ID,
        action: "borrar",
        resourceType: "tarea",
        resource: propia.id,
        before: {
          title: "Para borrar",
          description: null,
          priority: "alta",
          status: "pendiente",
          dueDate: "2026-12-01",
        },
        after: null,
        reason: null,
        correlation: null,
      },
    ]);
  });

  it("comprobar el borrado no deja auditoría", async () => {
    const { service, eventos } = escenario();
    const propia = await service.createTask(tecnico, { title: "Tarea" });

    await service.checkDelete(tecnico, propia.id);

    expect(eventos()).toEqual([]);
  });
});

// S9 (L18): «no hace una transacción de los dos querys, si fallan. No se llega a termino en bd.» El cambio y su
// registro son una sola operación: si falla el registro, no se aplica el cambio y el error llega a quien llama.
// Sustituye al comportamiento anterior (S8.5), que dejaba el cambio ya aplicado.
describe("S9: si la auditoría falla, no se aplica el cambio y el error se propaga", () => {
  const fallo = new Error("auditoría caída");
  const caida: AuditChangeLog = { record: () => Promise.reject(fallo) };

  async function conTareaYAuditoriaCaida() {
    // La tarea se crea con la auditoría normal (crear no audita) y después se rompe el registro.
    let rota = false;
    const log: AuditChangeLog = {
      record: (event) => (rota ? caida.record(event) : Promise.resolve()),
    };
    const entorno = escenario(log);
    const propia = await entorno.service.createTask(tecnico, { title: "Antes" });
    rota = true;
    return { ...entorno, propia };
  }

  it("editar: la tarea queda como estaba y el error se propaga", async () => {
    const { repository, service, propia } = await conTareaYAuditoriaCaida();

    await expect(service.editTask(tecnico, propia.id, { title: "Después" })).rejects.toBe(fallo);

    expect(repository.snapshot()).toEqual([propia]);
  });

  it("completar: la tarea queda pendiente y el error se propaga", async () => {
    const { repository, service, propia } = await conTareaYAuditoriaCaida();

    await expect(service.setStatus(tecnico, propia.id, "completada")).rejects.toBe(fallo);

    expect(repository.snapshot()).toEqual([propia]);
  });

  it("borrar: la tarea sigue activa y el error se propaga", async () => {
    const { repository, service, propia } = await conTareaYAuditoriaCaida();

    await expect(service.deleteTask(tecnico, propia.id)).rejects.toBe(fallo);

    expect(repository.snapshot()).toEqual([propia]);
    await expect(service.getTask(tecnico, propia.id)).resolves.toEqual(propia);
  });

  it("una corrección sin cambios no toca la auditoría, así que no falla aunque esté caída", async () => {
    const { service, propia } = await conTareaYAuditoriaCaida();

    await expect(service.editTask(tecnico, propia.id, { title: "Antes" })).resolves.toEqual(propia);
  });

  it("cerrar y reabrir mes: si la auditoría falla, el estado del mes no cambia", async () => {
    const { periodService } = escenario(caida);

    await expect(periodService.closeMonth(admin, MES_ACTUAL)).rejects.toBe(fallo);
    expect(await periodService.isOpenFor(AHORA)).toBe(true);
  });
});
