// Parte 13 (S2, S6.1, S6.2, S6.3, S6.9): modelo del informe mensual. Se usa la política real (`authorize`), el
// servicio de horas real y repositorios en memoria. Todo sintético.
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { ChangeEvent } from "../../../src/domain/audit-changes.ts";
import type { Role } from "../../../src/domain/authorization.ts";
import {
  newBlock,
  newBudget,
  newClient,
  newProject,
  newSubclient,
} from "../../../src/domain/catalog/entities.ts";
import { createDetailAccess } from "../../../src/domain/detail-access.ts";
import { createHoursService } from "../../../src/domain/hours/hours-service.ts";
import { MAX_RECORD_ROWS } from "../../../src/domain/monthly-report/report-model.ts";
import { createReportService } from "../../../src/domain/monthly-report/report-service.ts";
import type { WorkSession } from "../../../src/domain/sessions/session.ts";
import type { Task } from "../../../src/domain/task.ts";
import { InMemoryAuditChanges } from "../../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryCatalogRepository } from "../../../src/persistence/in-memory-catalog-repository.ts";
import { InMemoryDisplayNames } from "../../../src/persistence/in-memory-display-names.ts";
import { InMemorySessionRepository } from "../../../src/persistence/in-memory-session-repository.ts";
import { InMemoryTaskRepository } from "../../../src/persistence/in-memory-task-repository.ts";
import { InMemoryTeamRepository } from "../../../src/persistence/in-memory-team-repository.ts";
import { authorize } from "../../../src/security/authorization.ts";
import type { Authorize } from "../../../src/domain/authorization.ts";

// Estas pruebas son del CONTENIDO del informe (reparto, totales, nombres), no de quién puede pedirlo: la puerta de la
// acción «informe» (los técnicos no pueden pedir el informe) se prueba con la función de autorización real en
// report-authorization.test.ts y en test/mcp/generate-report.test.ts. Aquí se deja pasar a cualquier rol.
const PERMITIR_INFORME: Authorize = () => ({ allowed: true, scope: "sin_propietario" });

// Viernes 2026-07-03, 09:00 UTC. Junio de 2026: Madrid en UTC+2.
const NOW = new Date(Date.UTC(2026, 6, 3, 9, 0));
const at = (mo: number, d: number, h: number, mi = 0): Date =>
  new Date(Date.UTC(2026, mo - 1, d, h, mi));

function mundoDeInforme() {
  const audit = new InMemoryAuditChanges();
  const tasks = new InMemoryTaskRepository(audit);
  const sessions = new InMemorySessionRepository(audit);
  const team = new InMemoryTeamRepository();
  const catalog = new InMemoryCatalogRepository(audit);
  const displayNames = new InMemoryDisplayNames();
  const aliases = new Map<string, string>();
  const owners = new Set<string>();
  const hoursService = createHoursService({
    authorize,
    sessions,
    tasks,
    team,
    directory: { listTechnicianIds: () => Promise.resolve([...owners]) },
    aliases: { aliasesFor: () => Promise.resolve(aliases) },
    detailAccess: createDetailAccess({ authorizer: authorize, auditLog: audit, now: () => NOW }),
    now: () => NOW,
  });
  const reports = createReportService({
    authorize: PERMITIR_INFORME,
    hoursService,
    catalog,
    displayNames,
  });

  const evento: ChangeEvent = {
    occurredAt: NOW,
    actor: randomUUID(),
    action: "crear",
    resourceType: "cliente",
    resource: null,
    before: null,
    after: null,
    reason: null,
    correlation: null,
  };
  const catalogo = {
    async cliente(name: string): Promise<string> {
      const id = randomUUID();
      await catalog.insertAudited("cliente", newClient(id, name, NOW), evento);
      return id;
    },
    async subcliente(clientId: string, name: string): Promise<string> {
      const id = randomUUID();
      await catalog.insertAudited("subcliente", newSubclient(id, clientId, name, NOW), evento);
      return id;
    },
    async proyecto(name: string): Promise<string> {
      const id = randomUUID();
      await catalog.insertAudited("proyecto", newProject(id, name, null, NOW), evento);
      return id;
    },
    async bloque(department: string, name: string): Promise<string> {
      const id = randomUUID();
      await catalog.insertAudited("bloque", newBlock(id, department, name, NOW), evento);
      return id;
    },
    async presupuesto(number: string, clientId: string): Promise<string> {
      const id = randomUUID();
      await catalog.insertBudgetAudited(newBudget(id, number, clientId, null, NOW), evento);
      return id;
    },
  };

  const tecnico = (alias: string, displayName?: string) => {
    const id = randomUUID();
    aliases.set(id, alias);
    owners.add(id);
    if (displayName !== undefined) displayNames.set(id, displayName);
    return { id, role: "tecnico" as Role };
  };
  async function tarea(ownerId: string, links: Partial<Task> = {}): Promise<Task> {
    const task: Task = {
      id: randomUUID(),
      ownerId,
      title: "Tarea sintética",
      description: null,
      priority: "media",
      status: "pendiente",
      dueDate: null,
      createdAt: at(1, 5, 8),
      updatedAt: at(1, 5, 8),
      deletedAt: null,
      ...links,
    };
    await tasks.insert(task);
    return task;
  }
  async function sesion(task: Task, start: Date, end: Date | null): Promise<WorkSession> {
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
  }
  const actor = (role: Role) => ({ id: randomUUID(), role });
  return {
    audit,
    hoursService,
    reports,
    team,
    catalogo,
    tecnico,
    tarea,
    sesion,
    actor,
    displayNames,
  };
}

describe("informe mensual: estructura y contenido (S6.1, S6.9)", () => {
  it("el Registro lleva una fila por sesión con fecha, técnico, vínculos legibles, horas de Madrid, duración real e imputada", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417", "Ana P.");
    const cliente = await w.catalogo.cliente("Taller Norte");
    const sub = await w.catalogo.subcliente(cliente, "Nave Este");
    const proyecto = await w.catalogo.proyecto("Reforma de cubierta");
    const bloque = await w.catalogo.bloque("Estructuras", "Soldadura");
    const presupuesto = await w.catalogo.presupuesto("PRE-2026-0417", cliente);
    const tarea = await w.tarea(tec.id, {
      clientId: cliente,
      subclientId: sub,
      projectId: proyecto,
      blockId: bloque,
      budgetId: presupuesto,
    });
    await w.sesion(tarea, at(6, 9, 7), at(6, 9, 9)); // 09:00-11:00 en Madrid

    const model = await w.reports.buildMonthlyReport(tec, { month: "2026-06" });

    expect(model.month).toBe("2026-06");
    expect(model.year).toBe(2026);
    expect(model.scope).toBe("propio");
    expect(model.detail).toBe(true);
    expect(model.record).toEqual([
      {
        date: "2026-06-09",
        alias: "TEC-0417",
        displayName: "Ana P.",
        technician: "Ana P. (TEC-0417)",
        client: "Taller Norte",
        subclient: "Nave Este",
        project: "Reforma de cubierta",
        budget: "PRE-2026-0417",
        block: "Estructuras / Soldadura",
        startTime: "09:00",
        endTime: "11:00",
        endDay: "2026-06-09",
        crossesMidnight: false,
        open: false,
        realHours: 2,
        imputedHours: 2,
      },
    ]);
  });

  it("las tareas sin presupuesto se muestran y se agrupan como «Sin presupuesto»", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417");
    const cliente = await w.catalogo.cliente("Taller Norte");
    const presupuesto = await w.catalogo.presupuesto("PRE-2026-0417", cliente);
    const con = await w.tarea(tec.id, { clientId: cliente, budgetId: presupuesto });
    const sin = await w.tarea(tec.id, { clientId: cliente });
    await w.sesion(con, at(6, 9, 7), at(6, 9, 8));
    await w.sesion(sin, at(6, 10, 7), at(6, 10, 9));

    const model = await w.reports.buildMonthlyReport(tec, { month: "2026-06" });

    expect(model.record.map((r) => r.budget)).toEqual(["PRE-2026-0417", "Sin presupuesto"]);
    expect(model.summary.byBudget).toEqual([
      { name: "PRE-2026-0417", monthHours: 1, yearHours: 1 },
      { name: "Sin presupuesto", monthHours: 2, yearHours: 2 },
    ]);
    expect(model.totals.withoutBudgetHours).toBe(2);
  });

  it("sin nombre visible se muestra solo el alias, y nunca ids ni identificadores internos", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417");
    const cliente = await w.catalogo.cliente("Taller Norte");
    const tarea = await w.tarea(tec.id, { clientId: cliente });
    await w.sesion(tarea, at(6, 9, 7), at(6, 9, 8));
    const model = await w.reports.buildMonthlyReport(tec, { month: "2026-06" });
    expect(model.record[0]?.technician).toBe("TEC-0417");
    expect(model.record[0]?.displayName).toBeNull();
    const text = JSON.stringify(model);
    expect(text).not.toContain(tec.id);
    expect(text).not.toContain(cliente);
    expect(text).not.toContain(tarea.id);
  });

  it("un id sin entrada en el catálogo se muestra como «(desconocido)», nunca el id", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417");
    const huerfano = randomUUID();
    const tarea = await w.tarea(tec.id, { clientId: huerfano, budgetId: randomUUID() });
    await w.sesion(tarea, at(6, 9, 7), at(6, 9, 8));
    const model = await w.reports.buildMonthlyReport(tec, { month: "2026-06" });
    expect(model.record[0]?.client).toBe("(desconocido)");
    expect(model.record[0]?.budget).toBe("(desconocido)");
    expect(JSON.stringify(model)).not.toContain(huerfano);
  });
});

describe("informe mensual: reparto, medianoche y sesiones abiertas (S6.3)", () => {
  it("sesiones solapadas: duración real 2 h y 2 h, imputadas 1,5 h y 1,5 h (ejemplo del plan)", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417");
    const a = await w.tarea(tec.id);
    const b = await w.tarea(tec.id);
    await w.sesion(a, at(6, 9, 7), at(6, 9, 9));
    await w.sesion(b, at(6, 9, 8), at(6, 9, 10));
    const model = await w.reports.buildMonthlyReport(tec, { month: "2026-06" });
    expect(model.record.map((r) => [r.realHours, r.imputedHours])).toEqual([
      [2, 1.5],
      [2, 1.5],
    ]);
    expect(model.totals).toMatchObject({
      totalImputedHours: 3,
      totalRealHours: 4,
      sessionCount: 2,
    });
  });

  it("la suma de las filas redondeadas cuadra con el total aunque haya que ajustar", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417");
    for (let i = 0; i < 3; i += 1) await w.sesion(await w.tarea(tec.id), at(6, 9, 7), at(6, 9, 8));
    const model = await w.reports.buildMonthlyReport(tec, { month: "2026-06" });
    const sum = model.record.reduce((acc, r) => acc + Math.round(r.imputedHours * 100), 0);
    expect(sum).toBe(Math.round(model.totals.totalImputedHours * 100));
    expect(model.totals.totalImputedHours).toBe(1);
  });

  it("una sesión que pasa de medianoche queda marcada con el día en que termina; una abierta, como abierta", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417");
    await w.sesion(await w.tarea(tec.id), at(6, 9, 21), at(6, 9, 23)); // 23:00-01:00 en Madrid
    await w.sesion(await w.tarea(tec.id), at(6, 20, 7), null); // abierta
    const model = await w.reports.buildMonthlyReport(tec, { month: "2026-06" });
    expect(model.record[0]).toMatchObject({
      date: "2026-06-09",
      startTime: "23:00",
      endTime: "01:00",
      endDay: "2026-06-10",
      crossesMidnight: true,
      open: false,
      realHours: 2,
    });
    expect(model.record[1]).toMatchObject({ endTime: null, endDay: null, open: true });
  });

  it("una sesión que empieza el último día del mes a las 23:30 cuenta entera en ese mes; la de las 00:30 del día 1, en el siguiente", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417");
    await w.sesion(await w.tarea(tec.id), at(6, 30, 21, 30), at(7, 1, 0, 30)); // 23:30-02:30 Madrid
    await w.sesion(await w.tarea(tec.id), at(6, 30, 22, 30), at(6, 30, 23, 30)); // 00:30 del 1 de julio
    const junio = await w.reports.buildMonthlyReport(tec, { month: "2026-06" });
    const julio = await w.reports.buildMonthlyReport(tec, { month: "2026-07" });
    expect(junio.record.map((r) => [r.startTime, r.realHours])).toEqual([["23:30", 3]]);
    expect(julio.record.map((r) => [r.startTime, r.realHours])).toEqual([["00:30", 1]]);
  });
});

describe("informe mensual: Resumen del mes y del año (S2)", () => {
  it("horas del mes y del año por cliente y bloque, con filtro opcional por bloque", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417");
    const norte = await w.catalogo.cliente("Taller Norte");
    const sur = await w.catalogo.cliente("Taller Sur");
    const soldadura = await w.catalogo.bloque("Estructuras", "Soldadura");
    const pintura = await w.catalogo.bloque("Acabados", "Pintura");
    const enero = await w.tarea(tec.id, { clientId: norte, blockId: soldadura });
    const junioN = await w.tarea(tec.id, { clientId: norte, blockId: pintura });
    const junioS = await w.tarea(tec.id, { clientId: sur, blockId: soldadura });
    await w.sesion(enero, at(1, 12, 8), at(1, 12, 11)); // 3 h en enero
    await w.sesion(junioN, at(6, 9, 7), at(6, 9, 9)); // 2 h
    await w.sesion(junioS, at(6, 10, 7), at(6, 10, 8)); // 1 h
    await w.sesion(enero, at(7, 2, 7), at(7, 2, 8)); // julio: fuera del año hasta junio

    const model = await w.reports.buildMonthlyReport(tec, { month: "2026-06" });

    expect(model.summary.byClient).toEqual([
      { name: "Taller Norte", monthHours: 2, yearHours: 5 },
      { name: "Taller Sur", monthHours: 1, yearHours: 1 },
    ]);
    expect(model.summary.byBlock).toEqual([
      { name: "Acabados / Pintura", monthHours: 2, yearHours: 2 },
      { name: "Estructuras / Soldadura", monthHours: 1, yearHours: 4 },
    ]);
    expect(model.summary.totalMonthHours).toBe(3);
    expect(model.summary.totalYearHours).toBe(6);

    const filtrado = await w.reports.buildMonthlyReport(tec, {
      month: "2026-06",
      blockId: soldadura,
    });
    expect(filtrado.filters.block).toBe("Estructuras / Soldadura");
    expect(filtrado.record).toHaveLength(1);
    expect(filtrado.summary.byClient).toEqual([
      { name: "Taller Norte", monthHours: 0, yearHours: 3 },
      { name: "Taller Sur", monthHours: 1, yearHours: 1 },
    ]);
  });

  it("subcliente y proyecto ausentes se agrupan como «Sin subcliente» y «Sin proyecto», al final", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417");
    const cliente = await w.catalogo.cliente("Taller Norte");
    const sub = await w.catalogo.subcliente(cliente, "Nave Este");
    await w.sesion(
      await w.tarea(tec.id, { clientId: cliente, subclientId: sub }),
      at(6, 9, 7),
      at(6, 9, 8),
    );
    await w.sesion(await w.tarea(tec.id, { clientId: cliente }), at(6, 10, 7), at(6, 10, 8));
    const model = await w.reports.buildMonthlyReport(tec, { month: "2026-06" });
    expect(model.summary.bySubclient.map((r) => r.name)).toEqual(["Nave Este", "Sin subcliente"]);
    expect(model.summary.byProject.map((r) => r.name)).toEqual(["Sin proyecto"]);
  });
});

describe("informe mensual: totales iguales a consultar_horas (S6.2)", () => {
  it("el total imputado, el real y las horas sin presupuesto coinciden con `query` para el mismo alcance", async () => {
    const w = mundoDeInforme();
    const a = w.tecnico("TEC-0417");
    const b = w.tecnico("TEC-0583");
    const cliente = await w.catalogo.cliente("Taller Norte");
    const presupuesto = await w.catalogo.presupuesto("PRE-2026-0417", cliente);
    await w.sesion(
      await w.tarea(a.id, { clientId: cliente, budgetId: presupuesto }),
      at(6, 9, 7),
      at(6, 9, 9),
    );
    await w.sesion(await w.tarea(a.id, { clientId: cliente }), at(6, 9, 8), at(6, 9, 10));
    await w.sesion(await w.tarea(b.id, { clientId: cliente }), at(6, 11, 7), at(6, 11, 8, 20));
    await w.sesion(await w.tarea(b.id), at(6, 12, 7), at(6, 12, 8, 10));
    const admin = w.actor("administracion");
    const direccion = w.actor("direccion");
    const rango = { from: "2026-06-01", to: "2026-06-30" };

    const informe = await w.reports.buildMonthlyReport(admin, { month: "2026-06" });
    const horas = await w.hoursService.query(admin, rango);
    const resumen = await w.hoursService.query(direccion, rango);

    if (horas.kind !== "detail" || resumen.kind !== "summary") throw new Error("forma inesperada");
    expect(informe.totals.totalImputedHours).toBe(horas.totalImputedHours);
    expect(informe.totals.totalRealHours).toBe(horas.totalRealHours);
    expect(informe.totals.withoutBudgetHours).toBe(resumen.withoutBudgetHours);
    expect(informe.totals.sessionCount).toBe(4);
  });

  it("un técnico: sus totales coinciden con los de `query` de su propio ámbito", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417");
    await w.sesion(await w.tarea(tec.id), at(6, 9, 7), at(6, 9, 9));
    await w.sesion(await w.tarea(tec.id), at(6, 9, 8), at(6, 9, 10, 7));
    const informe = await w.reports.buildMonthlyReport(tec, { month: "2026-06" });
    const horas = await w.hoursService.query(tec, { from: "2026-06-01", to: "2026-06-30" });
    if (horas.kind !== "detail") throw new Error("forma inesperada");
    expect(informe.totals.totalImputedHours).toBe(horas.totalImputedHours);
    expect(informe.totals.totalRealHours).toBe(horas.totalRealHours);
  });
});

describe("informe mensual: entrada y límites", () => {
  it.each(["2026-6", "2026-13", "junio", "2026-06-01", ""])(
    "rechaza el mes «%s»",
    async (month) => {
      const w = mundoDeInforme();
      await expect(
        w.reports.buildMonthlyReport(w.tecnico("TEC-0417"), { month }),
      ).rejects.toMatchObject({
        code: "entrada_invalida",
      });
    },
  );

  it("rechaza con un error claro un Registro de más de 50 000 filas", async () => {
    const w = mundoDeInforme();
    const entry = {
      ownerId: randomUUID(),
      alias: "TEC-0417",
      sessionId: randomUUID(),
      taskId: randomUUID(),
      task: undefined,
      startedAt: at(6, 9, 7),
      endedAt: at(6, 9, 8),
      realMs: 3_600_000,
      imputedMs: 3_600_000,
    };
    const stub = createReportService({
      authorize: PERMITIR_INFORME,
      hoursService: {
        sessionRows: () =>
          Promise.resolve({
            detail: true,
            scope: "propio",
            entries: Array.from({ length: MAX_RECORD_ROWS + 1 }, (_, i) => ({
              ...entry,
              sessionId: String(i),
            })),
          }),
      },
      catalog: new InMemoryCatalogRepository(),
      displayNames: new InMemoryDisplayNames(),
    });
    const error: unknown = await stub
      .buildMonthlyReport(w.tecnico("TEC-0417"), { month: "2026-06" })
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "entrada_invalida" });
    expect((error as Error).message).toContain("demasiadas filas");
  });
});
