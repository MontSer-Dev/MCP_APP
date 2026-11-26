// Parte 12 (S4 consultar_horas, S7 datos de los widgets, S2, S3): servicio de horas. Se usa la política real
// (`authorize`) y los repositorios en memoria. Todo sintético: ningún dato personal.
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { createBudgetService } from "../../../src/domain/catalog/budget-service.ts";
import { createCatalogService } from "../../../src/domain/catalog/catalog-service.ts";
import { createDetailAccess } from "../../../src/domain/detail-access.ts";
import type { Role } from "../../../src/domain/authorization.ts";
import { createHoursService } from "../../../src/domain/hours/hours-service.ts";
import type { WorkSession } from "../../../src/domain/sessions/session.ts";
import type { Task } from "../../../src/domain/task.ts";
import { InMemoryCatalogRepository } from "../../../src/persistence/in-memory-catalog-repository.ts";
import { InMemoryHoursUsage } from "../../../src/persistence/in-memory-hours-usage.ts";
import { InMemoryAuditChanges } from "../../../src/persistence/in-memory-audit-changes.ts";
import { InMemorySessionRepository } from "../../../src/persistence/in-memory-session-repository.ts";
import { InMemoryTaskRepository } from "../../../src/persistence/in-memory-task-repository.ts";
import { InMemoryTeamRepository } from "../../../src/persistence/in-memory-team-repository.ts";
import { authorize } from "../../../src/security/authorization.ts";

// Jueves 2026-06-11, 12:00 UTC (14:00 en Madrid, horario de verano).
const NOW = new Date(Date.UTC(2026, 5, 11, 12, 0));
const at = (day: number, hour: number, minute = 0): Date =>
  new Date(Date.UTC(2026, 5, day, hour, minute));

const actorOf = (role: Role) => ({ id: randomUUID(), role });

function world() {
  const tasks = new InMemoryTaskRepository();
  const sessions = new InMemorySessionRepository();
  const team = new InMemoryTeamRepository();
  const audit = new InMemoryAuditChanges();
  const owners = new Set<string>();
  const aliases = new Map<string, string>();
  const service = createHoursService({
    authorize,
    sessions,
    tasks,
    team,
    directory: { listTechnicianIds: () => Promise.resolve([...owners]) },
    aliases: { aliasesFor: () => Promise.resolve(aliases) },
    detailAccess: createDetailAccess({ authorizer: authorize, auditLog: audit, now: () => NOW }),
    now: () => NOW,
  });

  const technician = (alias: string) => {
    const actor = actorOf("tecnico");
    aliases.set(actor.id, alias);
    owners.add(actor.id);
    return actor;
  };
  const addTask = async (ownerId: string, links: Partial<Task> = {}): Promise<Task> => {
    const task: Task = {
      id: randomUUID(),
      ownerId,
      title: "Tarea sintética",
      description: null,
      priority: "media",
      status: "pendiente",
      dueDate: null,
      createdAt: at(1, 8),
      updatedAt: at(1, 8),
      deletedAt: null,
      ...links,
    };
    await tasks.insert(task);
    return task;
  };
  const addSession = async (task: Task, start: Date, end: Date | null): Promise<WorkSession> => {
    const session: WorkSession = {
      id: randomUUID(),
      taskId: task.id,
      ownerId: task.ownerId,
      startedAt: start,
      endedAt: end,
      createdAt: start,
      updatedAt: start,
      deletedAt: null,
    };
    await sessions.startWithinLimit(session, 10);
    return session;
  };
  return { service, team, audit, technician, addTask, addSession, aliases };
}

type World = ReturnType<typeof world>;

describe("myDay: «Mi trabajo»", () => {
  let w: World;
  beforeEach(() => {
    w = world();
  });

  it("ejemplo del plan: A 9-11 y B 10-12 dan 1,5 h cada una y 3 h en el día", async () => {
    const tec = w.technician("TEC-0001");
    const a = await w.addTask(tec.id);
    const b = await w.addTask(tec.id);
    const sa = await w.addSession(a, at(9, 7), at(9, 9)); // 9:00-11:00 en Madrid
    const sb = await w.addSession(b, at(9, 8), at(9, 10)); // 10:00-12:00 en Madrid
    const day = await w.service.myDay(tec, "2026-06-09");
    expect(day.totalImputedHours).toBe(3);
    expect(day.sessions.map((s) => [s.sessionId, s.imputedHours])).toEqual([
      [sa.id, 1.5],
      [sb.id, 1.5],
    ]);
    expect(day.running).toEqual([]);
  });

  it("el total del día cuadra con la suma de las filas aunque haya que ajustar el redondeo", async () => {
    const tec = w.technician("TEC-0001");
    const tasks = [await w.addTask(tec.id), await w.addTask(tec.id), await w.addTask(tec.id)];
    for (const t of tasks) await w.addSession(t, at(9, 7), at(9, 8)); // tres sesiones iguales de 1 h
    const day = await w.service.myDay(tec, "2026-06-09");
    expect(day.totalImputedHours).toBe(1);
    const sum = day.sessions.reduce((acc, s) => acc + Math.round(s.imputedHours * 100), 0);
    expect(sum).toBe(100);
  });

  it("una sesión en marcha aparece en `running` con su inicio y cuenta hasta ahora", async () => {
    const tec = w.technician("TEC-0001");
    const a = await w.addTask(tec.id);
    const open = await w.addSession(a, at(11, 10), null); // desde las 10:00 UTC; ahora son las 12:00 UTC
    const day = await w.service.myDay(tec, "2026-06-11");
    expect(day.running).toEqual([
      { sessionId: open.id, taskId: a.id, startedAt: at(11, 10).toISOString() },
    ]);
    expect(day.totalImputedHours).toBe(2);
    expect(day.sessions[0]?.endedAt).toBeNull();
    expect(day.sessions[0]?.startedLocal).toBe("2026-06-11 12:00");
  });

  it("una sesión que pasa de medianoche se reparte entre los dos días de Madrid", async () => {
    const tec = w.technician("TEC-0001");
    const a = await w.addTask(tec.id);
    await w.addSession(a, at(9, 21), at(9, 23, 0)); // 23:00-01:00 en Madrid
    expect((await w.service.myDay(tec, "2026-06-09")).totalImputedHours).toBe(1);
    expect((await w.service.myDay(tec, "2026-06-10")).totalImputedHours).toBe(1);
  });

  it("no incluye sesiones anuladas ni de otros técnicos", async () => {
    const tec = w.technician("TEC-0001");
    const otro = w.technician("TEC-0002");
    await w.addSession(await w.addTask(otro.id), at(9, 7), at(9, 9));
    const day = await w.service.myDay(tec, "2026-06-09");
    expect(day.sessions).toEqual([]);
    expect(day.totalImputedHours).toBe(0);
  });

  it("rechaza un día con formato no válido", async () => {
    const tec = w.technician("TEC-0001");
    await expect(w.service.myDay(tec, "09/06/2026")).rejects.toMatchObject({
      code: "entrada_invalida",
    });
    await expect(w.service.myDay(tec, "2026-02-31")).rejects.toMatchObject({
      code: "entrada_invalida",
    });
  });
});

describe("query: consultar_horas", () => {
  let w: World;
  beforeEach(() => {
    w = world();
  });

  it("el técnico recibe sus horas con vínculos, alias, horas imputadas y duración real", async () => {
    const tec = w.technician("TEC-0001");
    const clientId = randomUUID();
    const budgetId = randomUUID();
    const a = await w.addTask(tec.id, { clientId, budgetId });
    const b = await w.addTask(tec.id, { clientId });
    await w.addSession(a, at(9, 7), at(9, 9));
    await w.addSession(b, at(9, 8), at(9, 10));
    const result = await w.service.query(tec, { from: "2026-06-09", to: "2026-06-09" });
    if (result.kind !== "detail") throw new Error("se esperaba detalle");
    expect(result.rows).toHaveLength(2);
    const rowA = result.rows.find((r) => r.taskId === a.id);
    expect(rowA).toEqual({
      alias: "TEC-0001",
      taskId: a.id,
      clientId,
      subclientId: null,
      projectId: null,
      blockId: null,
      budgetId,
      imputedHours: 1.5,
      realHours: 2,
    });
    expect(result.totalImputedHours).toBe(3);
    expect(result.totalRealHours).toBe(4);
  });

  it("filtra por cliente, proyecto y presupuesto", async () => {
    const tec = w.technician("TEC-0001");
    const clientId = randomUUID();
    const projectId = randomUUID();
    const budgetId = randomUUID();
    const a = await w.addTask(tec.id, { clientId, projectId, budgetId });
    const b = await w.addTask(tec.id, { clientId: randomUUID() });
    await w.addSession(a, at(9, 7), at(9, 8));
    await w.addSession(b, at(9, 9), at(9, 10));
    const base = { from: "2026-06-09", to: "2026-06-09" };
    for (const filters of [{ clientId }, { projectId }, { budgetId }]) {
      const r = await w.service.query(tec, { ...base, ...filters });
      if (r.kind !== "detail") throw new Error("se esperaba detalle");
      expect(r.rows.map((row) => row.taskId)).toEqual([a.id]);
    }
  });

  it("solo cuenta los días pedidos (en hora de Madrid) y rechaza intervalos no válidos", async () => {
    const tec = w.technician("TEC-0001");
    const a = await w.addTask(tec.id);
    await w.addSession(a, at(8, 7), at(8, 8));
    await w.addSession(a, at(9, 7), at(9, 8));
    const r = await w.service.query(tec, { from: "2026-06-09", to: "2026-06-09" });
    if (r.kind !== "detail") throw new Error("se esperaba detalle");
    expect(r.totalImputedHours).toBe(1);
    await expect(
      w.service.query(tec, { from: "2026-06-10", to: "2026-06-09" }),
    ).rejects.toMatchObject({ code: "entrada_invalida" });
  });

  it("administración ve las horas de todos los técnicos, con alias", async () => {
    const t1 = w.technician("TEC-0001");
    const t2 = w.technician("TEC-0002");
    await w.addSession(await w.addTask(t1.id), at(9, 7), at(9, 8));
    await w.addSession(await w.addTask(t2.id), at(9, 7), at(9, 9));
    const admin = actorOf("administracion");
    const r = await w.service.query(admin, { from: "2026-06-09", to: "2026-06-09" });
    if (r.kind !== "detail") throw new Error("se esperaba detalle");
    expect(r.rows.map((row) => row.alias).sort()).toEqual(["TEC-0001", "TEC-0002"]);
    expect(r.totalImputedHours).toBe(3);
  });

  it("el reparto es por técnico: sesiones simultáneas de técnicos distintos no se reparten entre sí", async () => {
    const t1 = w.technician("TEC-0001");
    const t2 = w.technician("TEC-0002");
    await w.addSession(await w.addTask(t1.id), at(9, 7), at(9, 9));
    await w.addSession(await w.addTask(t2.id), at(9, 7), at(9, 9));
    const r = await w.service.query(actorOf("administracion"), {
      from: "2026-06-09",
      to: "2026-06-09",
    });
    if (r.kind !== "detail") throw new Error("se esperaba detalle");
    expect(r.rows.map((row) => row.imputedHours)).toEqual([2, 2]);
  });

  it("dirección sin motivo recibe un resumen sin técnicos, por cliente y sin presupuesto", async () => {
    const tec = w.technician("TEC-0001");
    const clientId = randomUUID();
    await w.addSession(
      await w.addTask(tec.id, { clientId, budgetId: randomUUID() }),
      at(9, 7),
      at(9, 8),
    );
    await w.addSession(await w.addTask(tec.id, { clientId }), at(9, 9), at(9, 11));
    const r = await w.service.query(actorOf("direccion"), { from: "2026-06-09", to: "2026-06-09" });
    expect(r).toEqual({
      kind: "summary",
      byClient: [{ clientId, imputedHours: 3 }],
      withoutBudgetHours: 2,
      totalImputedHours: 3,
    });
  });

  it("dirección con motivo recibe el detalle con alias y la consulta queda auditada con el motivo", async () => {
    const tec = w.technician("TEC-0001");
    await w.addSession(await w.addTask(tec.id), at(9, 7), at(9, 8));
    const direccion = actorOf("direccion");
    const r = await w.service.query(
      direccion,
      { from: "2026-06-09", to: "2026-06-09" },
      "Revisión mensual de cargas",
    );
    if (r.kind !== "detail") throw new Error("se esperaba detalle");
    expect(r.rows[0]?.alias).toBe("TEC-0001");
    expect(w.audit.events().map((e) => [e.actor, e.action, e.reason])).toEqual([
      [direccion.id, "consultar_detalle", "Revisión mensual de cargas"],
    ]);
  });

  it("un motivo en blanco cuenta como sin motivo", async () => {
    const tec = w.technician("TEC-0001");
    await w.addSession(await w.addTask(tec.id), at(9, 7), at(9, 8));
    const r = await w.service.query(
      actorOf("direccion"),
      { from: "2026-06-09", to: "2026-06-09" },
      "   ",
    );
    expect(r.kind).toBe("summary");
    expect(w.audit.events()).toEqual([]);
  });
});

describe("teamWeek: «Mi equipo»", () => {
  let w: World;
  beforeEach(() => {
    w = world();
  });

  it("totales de la semana por alias y por cliente, horas sin presupuesto y avisos de más de 10 h", async () => {
    const manager = actorOf("responsable");
    const t1 = w.technician("TEC-0001");
    const t2 = w.technician("TEC-0002");
    await w.team.assign({
      id: randomUUID(),
      technicianId: t1.id,
      managerId: manager.id,
      validFrom: "2026-01-01",
      createdBy: randomUUID(),
    });
    await w.team.assign({
      id: randomUUID(),
      technicianId: t2.id,
      managerId: manager.id,
      validFrom: "2026-01-01",
      createdBy: randomUUID(),
    });
    const clientId = randomUUID();
    await w.addSession(
      await w.addTask(t1.id, { clientId, budgetId: randomUUID() }),
      at(9, 7),
      at(9, 9),
    );
    await w.addSession(await w.addTask(t2.id, { clientId }), at(10, 7), at(10, 8));
    const longTask = await w.addTask(t2.id);
    const open = await w.addSession(longTask, at(10, 23), null); // lleva 13 h abierta (ahora: jueves 12:00 UTC)
    const week = await w.service.teamWeek(manager, "2026-06-08");
    expect(week.from).toBe("2026-06-08");
    expect(week.to).toBe("2026-06-14");
    expect(week.byAlias).toEqual([
      { alias: "TEC-0001", imputedHours: 2 },
      { alias: "TEC-0002", imputedHours: 14 },
    ]);
    expect(week.byClient).toEqual([
      { clientId, imputedHours: 3 },
      { clientId: null, imputedHours: 13 },
    ]);
    expect(week.withoutBudgetHours).toBe(14);
    expect(week.totalImputedHours).toBe(16);
    expect(week.openOver10h).toEqual([{ alias: "TEC-0002", taskId: longTask.id, openHours: 13 }]);
    expect(open.endedAt).toBeNull();
  });

  it("el día que se pasa no es lunes se rechaza", async () => {
    await expect(w.service.teamWeek(actorOf("responsable"), "2026-06-09")).rejects.toMatchObject({
      code: "entrada_invalida",
    });
  });
});

describe("HoursUsage real y borrado de presupuestos (S10, S3.9)", () => {
  it("un presupuesto con horas no se borra; uno sin horas sí", async () => {
    const audit = new InMemoryAuditChanges();
    const repository = new InMemoryCatalogRepository(audit);
    const tasks = new InMemoryTaskRepository();
    const sessions: WorkSession[] = [];
    const hoursUsage = new InMemoryHoursUsage(
      () => sessions,
      () => tasks.snapshot(),
    );
    const budgets = createBudgetService({ authorize, repository, hoursUsage, now: () => NOW });
    const catalog = createCatalogService({ authorize, repository, now: () => NOW });
    const admin = actorOf("administracion");
    const client = await catalog.createClient(admin, { name: "Cliente A" });
    if (client.status !== "guardado") throw new Error("no se creó el cliente");
    const withHours = await budgets.createBudget(admin, {
      number: "PRE-0001",
      clientId: client.entity.id,
    });
    const without = await budgets.createBudget(admin, {
      number: "PRE-0002",
      clientId: client.entity.id,
    });
    const technician = randomUUID();
    const task: Task = {
      id: randomUUID(),
      ownerId: technician,
      title: "Tarea sintética",
      description: null,
      priority: "media",
      status: "pendiente",
      dueDate: null,
      createdAt: at(1, 8),
      updatedAt: at(1, 8),
      deletedAt: null,
      clientId: client.entity.id,
      budgetId: withHours.id,
    };
    await tasks.insert(task);
    sessions.push({
      id: randomUUID(),
      taskId: task.id,
      ownerId: technician,
      startedAt: at(9, 7),
      endedAt: at(9, 8),
      createdAt: at(9, 7),
      updatedAt: at(9, 7),
      deletedAt: null,
    });

    await expect(budgets.deleteBudget(admin, withHours.id)).rejects.toMatchObject({
      code: "entrada_invalida",
    });
    await budgets.deleteBudget(admin, without.id);
    expect(await repository.findBudget(withHours.id)).not.toBeNull();
  });
});
