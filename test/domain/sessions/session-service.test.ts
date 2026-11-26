// Parte 12, T1 y T2 (S2, S6.1, S6.2): iniciar y parar sesiones con el reloj del servidor, sin aceptar jamás una
// hora externa; idempotencia por tarea y límite de 2 sesiones abiertas por técnico. Se usa la función real
// de autorización (`authorize`, importada solo desde la prueba) y repositorios en memoria. Datos sintéticos.
import { describe, expect, expectTypeOf, it } from "vitest";
import { DomainError } from "../../../src/domain/errors.ts";
import type { Role } from "../../../src/domain/authorization.ts";
import type { Task } from "../../../src/domain/task.ts";
import {
  createSessionService,
  type SessionActor,
  type SessionTaskInput,
} from "../../../src/domain/sessions/session-service.ts";
import { InMemoryAuditChanges } from "../../../src/persistence/in-memory-audit-changes.ts";
import { InMemorySessionRepository } from "../../../src/persistence/in-memory-session-repository.ts";
import { InMemoryTaskRepository } from "../../../src/persistence/in-memory-task-repository.ts";
import { authorize } from "../../../src/security/authorization.ts";

const TECNICO_ID = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const OTRO_ID = "1111aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const AJENO_ID = "2222aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const T0 = new Date("2026-11-20T09:00:00.000Z");

const tecnico: SessionActor = { id: TECNICO_ID, role: "tecnico" };

function tarea(n: number, ownerId = TECNICO_ID, over: Partial<Task> = {}): Task {
  return {
    id: `a000000${String(n)}-bbbb-4ccc-8ddd-eeeeeeeeeeee`,
    ownerId,
    title: `Tarea sintética ${String(n)}`,
    description: null,
    priority: "media",
    status: "pendiente",
    dueDate: null,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    ...over,
  };
}

// Reloj controlable: cada prueba lo mueve con `reloj.at(...)`.
function escenario(
  tasks: readonly Task[] = [1, 2, 3].map((n) => tarea(n)),
  isMonthOpen: (date: Date) => Promise<boolean> = () => Promise.resolve(true),
) {
  const audit = new InMemoryAuditChanges();
  const sessions = new InMemorySessionRepository(audit);
  const taskRepository = new InMemoryTaskRepository(audit);
  const reloj = {
    ahora: T0,
    at(date: Date) {
      this.ahora = date;
    },
  };
  let contador = 0;
  const service = createSessionService({
    authorize,
    isMonthOpen,
    sessions,
    tasks: taskRepository,
    now: () => reloj.ahora,
    newId: () => `b000000${String(++contador)}-bbbb-4ccc-8ddd-eeeeeeeeeeee`,
  });
  return {
    service,
    sessions,
    reloj,
    audit,
    ready: Promise.all(tasks.map((t) => taskRepository.insert(t))),
  };
}

const idDe = (n: number): string => tarea(n).id;

describe("iniciar", () => {
  it("abre una sesión propia con la hora del servidor (S6.1)", async () => {
    const e = escenario();
    await e.ready;

    const sesion = await e.service.start(tecnico, { taskId: idDe(1) });

    expect(sesion).toMatchObject({
      taskId: idDe(1),
      ownerId: TECNICO_ID,
      startedAt: T0,
      endedAt: null,
      createdAt: T0,
      updatedAt: T0,
      deletedAt: null,
    });
    expect(await e.sessions.findOpenByOwner(TECNICO_ID)).toEqual([sesion]);
  });

  it("ignora cualquier hora, propietario o id que llegue por casting: la hora y el dueño son del servidor", async () => {
    const e = escenario();
    await e.ready;
    const colado = {
      taskId: idDe(1),
      startedAt: new Date("2020-01-01T00:00:00.000Z"),
      ownerId: AJENO_ID,
      id: "ffffffff-bbbb-4ccc-8ddd-eeeeeeeeeeee",
      endedAt: new Date("2020-01-02T00:00:00.000Z"),
    };

    const sesion = await e.service.start(tecnico, colado);

    expect(sesion.startedAt).toEqual(T0);
    expect(sesion.endedAt).toBeNull();
    expect(sesion.ownerId).toBe(TECNICO_ID);
    expect(sesion.id).not.toBe(colado.id);
  });

  it("una tarea ajena y una inexistente responden igual, «no encontrada»", async () => {
    const e = escenario([tarea(1), tarea(2, OTRO_ID)]);
    await e.ready;

    const ajena = await e.service.start(tecnico, { taskId: idDe(2) }).catch((x: unknown) => x);
    const inexistente = await e.service
      .start(tecnico, { taskId: idDe(9) })
      .catch((x: unknown) => x);

    expect(ajena).toBeInstanceOf(DomainError);
    expect(ajena).toMatchObject({ code: "no_encontrada" });
    expect(inexistente).toEqual(ajena);
  });

  it("una tarea borrada responde «no encontrada»", async () => {
    const e = escenario([tarea(1, TECNICO_ID, { deletedAt: T0 })]);
    await e.ready;

    await expect(e.service.start(tecnico, { taskId: idDe(1) })).rejects.toMatchObject({
      code: "no_encontrada",
    });
  });

  it("iniciar una tarea que ya está en marcha devuelve la existente y no crea otra (idempotente)", async () => {
    const e = escenario();
    await e.ready;
    const primera = await e.service.start(tecnico, { taskId: idDe(1) });
    e.reloj.at(new Date("2026-11-20T09:30:00.000Z"));

    const segunda = await e.service.start(tecnico, { taskId: idDe(1) });

    expect(segunda).toEqual(primera);
    expect(await e.sessions.findOpenByOwner(TECNICO_ID)).toHaveLength(1);
  });

  it("rechaza la tercera sesión simultánea con un mensaje claro (S6.2)", async () => {
    const e = escenario();
    await e.ready;
    await e.service.start(tecnico, { taskId: idDe(1) });
    await e.service.start(tecnico, { taskId: idDe(2) });

    const error = await e.service.start(tecnico, { taskId: idDe(3) }).catch((x: unknown) => x);

    expect(error).toBeInstanceOf(DomainError);
    expect(error).toMatchObject({
      code: "limite_alcanzado",
      message: "Ya tienes dos tareas en marcha. Para una tercera, para antes una de ellas.",
    });
    expect(await e.sessions.findOpenByOwner(TECNICO_ID)).toHaveLength(2);
  });

  it("tras parar una, se puede iniciar la tercera", async () => {
    const e = escenario();
    await e.ready;
    await e.service.start(tecnico, { taskId: idDe(1) });
    await e.service.start(tecnico, { taskId: idDe(2) });
    e.reloj.at(new Date("2026-11-20T10:00:00.000Z"));
    await e.service.stop(tecnico, { taskId: idDe(1) });

    const tercera = await e.service.start(tecnico, { taskId: idDe(3) });

    expect(tercera.endedAt).toBeNull();
  });

  it("varias iniciaciones simultáneas del mismo técnico nunca dejan más de 2 abiertas", async () => {
    const e = escenario(Array.from({ length: 6 }, (_, i) => tarea(i + 1)));
    await e.ready;

    const resultados = await Promise.allSettled(
      Array.from({ length: 6 }, (_, i) => e.service.start(tecnico, { taskId: idDe(i + 1) })),
    );

    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    expect(resultados.filter((r) => r.status === "rejected")).toHaveLength(4);
    expect(await e.sessions.findOpenByOwner(TECNICO_ID)).toHaveLength(2);
  });
});

describe("parar", () => {
  it("cierra la sesión abierta con la hora del servidor (S6.1)", async () => {
    const e = escenario();
    await e.ready;
    await e.service.start(tecnico, { taskId: idDe(1) });
    const fin = new Date("2026-11-20T11:00:00.000Z");
    e.reloj.at(fin);

    const cerrada = await e.service.stop(tecnico, { taskId: idDe(1) });

    expect(cerrada).toMatchObject({ endedAt: fin, updatedAt: fin, startedAt: T0 });
    expect(await e.sessions.findOpenByOwner(TECNICO_ID)).toEqual([]);
  });

  it("ignora una hora de fin enviada por casting", async () => {
    const e = escenario();
    await e.ready;
    await e.service.start(tecnico, { taskId: idDe(1) });
    const fin = new Date("2026-11-20T11:00:00.000Z");
    e.reloj.at(fin);

    const colado = { taskId: idDe(1), endedAt: new Date("2030-01-01T00:00:00.000Z") };

    const cerrada = await e.service.stop(tecnico, colado);

    expect(cerrada.endedAt).toEqual(fin);
  });

  it("sin sesión abierta de esa tarea propia responde «no encontrada» y no inventa nada", async () => {
    const e = escenario();
    await e.ready;

    await expect(e.service.stop(tecnico, { taskId: idDe(1) })).rejects.toMatchObject({
      code: "no_encontrada",
    });
    expect(await e.sessions.findByOwnerBetween(TECNICO_ID, new Date(0), new Date(1e14))).toEqual(
      [],
    );
  });

  it("parar dos veces seguidas: la segunda responde «no encontrada» y la sesión no cambia", async () => {
    const e = escenario();
    await e.ready;
    await e.service.start(tecnico, { taskId: idDe(1) });
    e.reloj.at(new Date("2026-11-20T11:00:00.000Z"));
    const cerrada = await e.service.stop(tecnico, { taskId: idDe(1) });
    e.reloj.at(new Date("2026-11-20T12:00:00.000Z"));

    await expect(e.service.stop(tecnico, { taskId: idDe(1) })).rejects.toMatchObject({
      code: "no_encontrada",
    });
    expect(await e.sessions.findActiveById(cerrada.id, TECNICO_ID)).toEqual(cerrada);
  });

  it("dos paradas simultáneas de la misma tarea dejan una sola cerrada y la otra «no encontrada»", async () => {
    const e = escenario();
    await e.ready;
    await e.service.start(tecnico, { taskId: idDe(1) });
    e.reloj.at(new Date("2026-11-20T11:00:00.000Z"));

    const resultados = await Promise.allSettled([
      e.service.stop(tecnico, { taskId: idDe(1) }),
      e.service.stop(tecnico, { taskId: idDe(1) }),
    ]);

    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await e.sessions.findOpenByOwner(TECNICO_ID)).toEqual([]);
  });

  it("no para la sesión de otro técnico: responde «no encontrada»", async () => {
    const e = escenario([tarea(1, OTRO_ID)]);
    await e.ready;
    const otro: SessionActor = { id: OTRO_ID, role: "tecnico" };
    await e.service.start(otro, { taskId: idDe(1) });

    await expect(e.service.stop(tecnico, { taskId: idDe(1) })).rejects.toMatchObject({
      code: "no_encontrada",
    });
    expect(await e.sessions.findOpenByOwner(OTRO_ID)).toHaveLength(1);
  });

  it("si el reloj no avanza, el fin queda 1 ms después del inicio (nunca fin <= inicio)", async () => {
    const e = escenario();
    await e.ready;
    await e.service.start(tecnico, { taskId: idDe(1) });

    const cerrada = await e.service.stop(tecnico, { taskId: idDe(1) });

    expect(cerrada.endedAt?.getTime()).toBe(T0.getTime() + 1);
  });
});

describe("la firma de iniciar y parar no admite hora externa (S6.1)", () => {
  it("el tipo de entrada solo tiene la tarea", () => {
    expectTypeOf<SessionTaskInput>().toEqualTypeOf<{ readonly taskId: string }>();
  });
});

const ROLES_SIN_ESCRITURA: readonly (Role | null)[] = [
  "responsable",
  "administracion",
  "direccion",
  null,
];

describe("pruebas de abuso: solo el técnico propietario escribe sesiones (S6.9, D8)", () => {
  it.each(ROLES_SIN_ESCRITURA)("el rol %s no puede iniciar ni una tarea propia", async (role) => {
    const e = escenario([tarea(1, AJENO_ID)]);
    await e.ready;
    const actor: SessionActor = { id: AJENO_ID, role };

    await expect(e.service.start(actor, { taskId: idDe(1) })).rejects.toMatchObject({
      code: "no_autorizado",
    });
    expect(await e.sessions.findOpenByOwner(AJENO_ID)).toEqual([]);
  });

  it.each(ROLES_SIN_ESCRITURA)("el rol %s no puede parar, corregir ni anular", async (role) => {
    const e = escenario([tarea(1, AJENO_ID)]);
    await e.ready;
    const propietario: SessionActor = { id: AJENO_ID, role: "tecnico" };
    const sesion = await e.service.start(propietario, { taskId: idDe(1) });
    const actor: SessionActor = { id: AJENO_ID, role };

    await expect(e.service.stop(actor, { taskId: idDe(1) })).rejects.toMatchObject({
      code: "no_autorizado",
    });
    await expect(
      e.service.correct(actor, sesion.id, { endedAt: new Date("2026-11-20T09:30:00.000Z") }),
    ).rejects.toMatchObject({ code: "no_autorizado" });
    await expect(e.service.cancel(actor, sesion.id)).rejects.toMatchObject({
      code: "no_autorizado",
    });
    expect(await e.sessions.findOpenByOwner(AJENO_ID)).toEqual([sesion]);
  });

  it("un técnico no puede parar, corregir ni anular la sesión de otro: «no encontrada»", async () => {
    const e = escenario([tarea(1, OTRO_ID)]);
    await e.ready;
    const otro: SessionActor = { id: OTRO_ID, role: "tecnico" };
    const sesion = await e.service.start(otro, { taskId: idDe(1) });

    await expect(e.service.stop(tecnico, { taskId: idDe(1) })).rejects.toMatchObject({
      code: "no_encontrada",
    });
    await expect(
      e.service.correct(tecnico, sesion.id, { endedAt: new Date("2026-11-20T09:30:00.000Z") }),
    ).rejects.toMatchObject({ code: "no_encontrada" });
    await expect(e.service.cancel(tecnico, sesion.id)).rejects.toMatchObject({
      code: "no_encontrada",
    });
    expect(await e.sessions.findOpenByOwner(OTRO_ID)).toEqual([sesion]);
  });
});

describe("mes cerrado (D11): se deniega para todos con el mismo error genérico", () => {
  const cerrado = () => Promise.resolve(false);

  it("no se puede iniciar", async () => {
    const e = escenario(undefined, cerrado);
    await e.ready;

    await expect(e.service.start(tecnico, { taskId: idDe(1) })).rejects.toMatchObject({
      code: "no_autorizado",
      message: "No tienes permiso para esta operación.",
    });
    expect(await e.sessions.findOpenByOwner(TECNICO_ID)).toEqual([]);
  });

  it("no se puede parar, corregir ni anular una sesión del mes cerrado", async () => {
    let abierto = true;
    const e = escenario(undefined, () => Promise.resolve(abierto));
    await e.ready;
    const sesion = await e.service.start(tecnico, { taskId: idDe(1) });
    abierto = false;
    e.reloj.at(new Date("2026-11-20T11:00:00.000Z"));

    await expect(e.service.stop(tecnico, { taskId: idDe(1) })).rejects.toMatchObject({
      code: "no_autorizado",
    });
    await expect(
      e.service.correct(tecnico, sesion.id, { endedAt: new Date("2026-11-20T10:00:00.000Z") }),
    ).rejects.toMatchObject({ code: "no_autorizado" });
    await expect(e.service.cancel(tecnico, sesion.id)).rejects.toMatchObject({
      code: "no_autorizado",
    });
    expect(await e.sessions.findActiveById(sesion.id, TECNICO_ID)).toEqual(sesion);
    expect(e.audit.events()).toEqual([]);
  });

  it("el mes que se consulta es el del inicio de la sesión", async () => {
    const consultadas: Date[] = [];
    const e = escenario(undefined, (date) => {
      consultadas.push(date);
      return Promise.resolve(true);
    });
    await e.ready;
    const sesion = await e.service.start(tecnico, { taskId: idDe(1) });
    e.reloj.at(new Date("2026-12-02T08:00:00.000Z"));

    await e.service.stop(tecnico, { taskId: idDe(1) });
    await e.service.cancel(tecnico, sesion.id);

    expect(consultadas).toEqual([T0, T0, T0]);
  });
});

describe("corregir (S6.8, S8)", () => {
  const FIN = new Date("2026-11-20T11:00:00.000Z");
  const TARDE = new Date("2026-11-20T18:00:00.000Z");

  async function conSesionCerrada(e: ReturnType<typeof escenario>, n = 1) {
    await e.ready;
    await e.service.start(tecnico, { taskId: idDe(n) });
    e.reloj.at(FIN);
    const cerrada = await e.service.stop(tecnico, { taskId: idDe(n) });
    e.reloj.at(TARDE);
    return cerrada;
  }

  it("cambia el fin, guarda la sesión y audita valor anterior y nuevo en la misma operación", async () => {
    const e = escenario();
    const cerrada = await conSesionCerrada(e);
    const nuevoFin = new Date("2026-11-20T11:30:00.000Z");

    const corregida = await e.service.correct(tecnico, cerrada.id, { endedAt: nuevoFin });

    expect(corregida).toMatchObject({ endedAt: nuevoFin, startedAt: T0, updatedAt: TARDE });
    expect(await e.sessions.findActiveById(cerrada.id, TECNICO_ID)).toEqual(corregida);
    expect(e.audit.events()).toEqual([
      {
        occurredAt: TARDE,
        actor: TECNICO_ID,
        action: "corregir",
        resourceType: "sesion",
        resource: cerrada.id,
        before: { endedAt: FIN.toISOString() },
        after: { endedAt: nuevoFin.toISOString() },
        reason: null,
        correlation: null,
      },
    ]);
  });

  it("cambia el inicio", async () => {
    const e = escenario();
    const cerrada = await conSesionCerrada(e);
    const nuevoInicio = new Date("2026-11-20T08:00:00.000Z");

    const corregida = await e.service.correct(tecnico, cerrada.id, { startedAt: nuevoInicio });

    expect(corregida.startedAt).toEqual(nuevoInicio);
    expect(e.audit.events()[0]).toMatchObject({
      before: { startedAt: T0.toISOString() },
      after: { startedAt: nuevoInicio.toISOString() },
    });
  });

  it("una sesión abierta se puede cerrar corrigiendo su fin", async () => {
    const e = escenario();
    await e.ready;
    const abierta = await e.service.start(tecnico, { taskId: idDe(1) });
    e.reloj.at(TARDE);

    const corregida = await e.service.correct(tecnico, abierta.id, { endedAt: FIN });

    expect(corregida.endedAt).toEqual(FIN);
    expect(e.audit.events()[0]).toMatchObject({ before: { endedAt: null } });
  });

  it("sin cambio real no se guarda nada ni se audita", async () => {
    const e = escenario();
    const cerrada = await conSesionCerrada(e);

    const resultado = await e.service.correct(tecnico, cerrada.id, {
      startedAt: new Date(T0),
      endedAt: new Date(FIN),
    });

    expect(resultado).toEqual(cerrada);
    expect(e.audit.events()).toEqual([]);
  });

  it.each([
    ["el fin es igual al inicio", { endedAt: T0 }],
    ["el fin es anterior al inicio", { endedAt: new Date("2026-11-20T08:00:00.000Z") }],
    ["el inicio es posterior al fin", { startedAt: new Date("2026-11-20T12:00:00.000Z") }],
    ["el fin está en el futuro", { endedAt: new Date("2026-11-20T18:00:00.001Z") }],
    ["el inicio está en el futuro", { startedAt: new Date("2030-01-01T00:00:00.000Z") }],
    ["una fecha no es válida", { endedAt: new Date("no es una fecha") }],
    // Una errata de año en el inicio haría que el reparto recorriera décadas día a día en cada consulta (verificador, B3).
    ["la sesión duraría más de 7 días", { startedAt: new Date("2026-11-10T09:00:00.000Z") }],
    ["el inicio es de hace décadas", { startedAt: new Date("2000-01-01T00:00:00.000Z") }],
  ])("rechaza si %s", async (_nombre, cambios) => {
    const e = escenario();
    const cerrada = await conSesionCerrada(e);

    await expect(e.service.correct(tecnico, cerrada.id, cambios)).rejects.toMatchObject({
      code: "entrada_invalida",
    });
    expect(await e.sessions.findActiveById(cerrada.id, TECNICO_ID)).toEqual(cerrada);
    expect(e.audit.events()).toEqual([]);
  });

  it("rechaza mover el inicio a un mes cerrado", async () => {
    const cerrados = new Set<string>();
    const e = escenario(undefined, (date) =>
      Promise.resolve(!cerrados.has(date.toISOString().slice(0, 7))),
    );
    const cerrada = await conSesionCerrada(e);
    cerrados.add("2026-10");

    await expect(
      e.service.correct(tecnico, cerrada.id, { startedAt: new Date("2026-10-31T23:00:00.000Z") }),
    ).rejects.toMatchObject({ code: "no_autorizado" });
    expect(await e.sessions.findActiveById(cerrada.id, TECNICO_ID)).toEqual(cerrada);
  });

  it("rechaza una corrección que deje más de 2 sesiones simultáneas", async () => {
    const e = escenario();
    await e.ready;
    // 1 y 2 de 9:00 a 10:00; 3 más tarde, de 12:00 a 13:00.
    await e.service.start(tecnico, { taskId: idDe(1) });
    await e.service.start(tecnico, { taskId: idDe(2) });
    e.reloj.at(new Date("2026-11-20T10:00:00.000Z"));
    await e.service.stop(tecnico, { taskId: idDe(1) });
    await e.service.stop(tecnico, { taskId: idDe(2) });
    e.reloj.at(new Date("2026-11-20T12:00:00.000Z"));
    await e.service.start(tecnico, { taskId: idDe(3) });
    e.reloj.at(new Date("2026-11-20T13:00:00.000Z"));
    const tercera = await e.service.stop(tecnico, { taskId: idDe(3) });
    e.reloj.at(TARDE);

    await expect(
      e.service.correct(tecnico, tercera.id, { startedAt: new Date("2026-11-20T09:30:00.000Z") }),
    ).rejects.toMatchObject({
      code: "limite_alcanzado",
      message: "Esa corrección dejaría más de dos tareas en marcha a la vez.",
    });
    expect(await e.sessions.findActiveById(tercera.id, TECNICO_ID)).toEqual(tercera);
    expect(e.audit.events()).toEqual([]);
  });

  it("una sesión que no existe responde «no encontrada»", async () => {
    const e = escenario();
    await e.ready;

    await expect(
      e.service.correct(tecnico, "c0000000-bbbb-4ccc-8ddd-eeeeeeeeeeee", { endedAt: FIN }),
    ).rejects.toMatchObject({ code: "no_encontrada" });
  });

  it("ignora por casting campos que no son inicio ni fin (propietario, tarea, borrado)", async () => {
    const e = escenario();
    const cerrada = await conSesionCerrada(e);
    const colado = {
      endedAt: new Date("2026-11-20T11:30:00.000Z"),
      ownerId: AJENO_ID,
      taskId: idDe(2),
      deletedAt: new Date(),
    };

    const corregida = await e.service.correct(tecnico, cerrada.id, colado);

    expect(corregida).toMatchObject({ ownerId: TECNICO_ID, taskId: idDe(1), deletedAt: null });
  });
});

describe("anular (S6.8, S8)", () => {
  it("hace un borrado lógico y audita el valor anterior (acción borrar)", async () => {
    const e = escenario();
    await e.ready;
    await e.service.start(tecnico, { taskId: idDe(1) });
    e.reloj.at(new Date("2026-11-20T11:00:00.000Z"));
    const cerrada = await e.service.stop(tecnico, { taskId: idDe(1) });
    const cuando = new Date("2026-11-20T18:00:00.000Z");
    e.reloj.at(cuando);

    await e.service.cancel(tecnico, cerrada.id);

    expect(await e.sessions.findActiveById(cerrada.id, TECNICO_ID)).toBeNull();
    expect(e.audit.events()).toEqual([
      {
        occurredAt: cuando,
        actor: TECNICO_ID,
        action: "borrar",
        resourceType: "sesion",
        resource: cerrada.id,
        before: {
          taskId: idDe(1),
          startedAt: T0.toISOString(),
          endedAt: "2026-11-20T11:00:00.000Z",
        },
        after: null,
        reason: null,
        correlation: null,
      },
    ]);
  });

  it("anular una sesión abierta libera su sitio entre las dos en marcha", async () => {
    const e = escenario();
    await e.ready;
    const abierta = await e.service.start(tecnico, { taskId: idDe(1) });

    await e.service.cancel(tecnico, abierta.id);

    expect(await e.sessions.findOpenByOwner(TECNICO_ID)).toEqual([]);
  });

  it("anular dos veces: la segunda responde «no encontrada» y no audita otra vez", async () => {
    const e = escenario();
    await e.ready;
    const abierta = await e.service.start(tecnico, { taskId: idDe(1) });
    await e.service.cancel(tecnico, abierta.id);

    await expect(e.service.cancel(tecnico, abierta.id)).rejects.toMatchObject({
      code: "no_encontrada",
    });
    expect(e.audit.events()).toHaveLength(1);
  });
});

// Comprobación previa al borrado: la capa MCP la usa antes de emitir el permiso de un solo uso, para no
// emitirlo si no se puede anular. No cambia nada ni audita.
describe("checkCancel (comprobación previa a anular)", () => {
  it("devuelve la sesión propia sin anularla ni auditar", async () => {
    const e = escenario();
    await e.ready;
    const abierta = await e.service.start(tecnico, { taskId: idDe(1) });

    const comprobada = await e.service.checkCancel(tecnico, abierta.id);

    expect(comprobada).toEqual(abierta);
    expect(await e.sessions.findActiveById(abierta.id, TECNICO_ID)).toEqual(abierta);
    expect(e.audit.events()).toEqual([]);
  });

  it.each(ROLES_SIN_ESCRITURA)("el rol %s no puede: no_autorizado", async (role) => {
    const e = escenario([tarea(1, AJENO_ID)]);
    await e.ready;
    const propia = await e.service.start({ id: AJENO_ID, role: "tecnico" }, { taskId: idDe(1) });

    await expect(e.service.checkCancel({ id: AJENO_ID, role }, propia.id)).rejects.toMatchObject({
      code: "no_autorizado",
    });
  });

  it("una sesión ajena, anulada o inexistente responde «no encontrada»", async () => {
    const e = escenario([tarea(1, OTRO_ID)]);
    await e.ready;
    const deOtro = await e.service.start({ id: OTRO_ID, role: "tecnico" }, { taskId: idDe(1) });

    await expect(e.service.checkCancel(tecnico, deOtro.id)).rejects.toMatchObject({
      code: "no_encontrada",
    });
    await expect(
      e.service.checkCancel(tecnico, "c0000000-bbbb-4ccc-8ddd-eeeeeeeeeeee"),
    ).rejects.toMatchObject({ code: "no_encontrada" });
  });

  it("con el mes cerrado se deniega con el error genérico", async () => {
    let abierto = true;
    const e = escenario(undefined, () => Promise.resolve(abierto));
    await e.ready;
    const sesion = await e.service.start(tecnico, { taskId: idDe(1) });
    abierto = false;

    await expect(e.service.checkCancel(tecnico, sesion.id)).rejects.toMatchObject({
      code: "no_autorizado",
    });
  });
});
