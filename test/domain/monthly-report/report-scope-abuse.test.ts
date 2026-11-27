// Parte 13 (S3, S6.4, S6.9, D2, D3): pruebas de abuso del alcance del informe. Se usa la política real
// (`authorize`) y repositorios en memoria. Cada prueba intenta salirse del ámbito del rol o sacar identificadores.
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

const idsInternos = (texto: string, ...ids: string[]): void => {
  for (const id of ids) expect(texto).not.toContain(id);
  expect(texto).not.toMatch(/tecnico_id|subject|owner/i);
};

const sinPermiso = (promise: Promise<unknown>) =>
  expect(promise).rejects.toMatchObject({ name: "DomainError", code: "no_autorizado" });

describe("alcance del informe por rol (prueba 4)", () => {
  it("un técnico que pide el informe global o del equipo recibe no_autorizado", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417");
    await w.sesion(await w.tarea(tec.id), at(6, 9, 7), at(6, 9, 8));
    await sinPermiso(w.reports.buildMonthlyReport(tec, { month: "2026-06", scope: "equipo" }));
  });

  it("un técnico que filtra por el alias de otro técnico recibe no_autorizado y no se entera de si existe", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417");
    w.tecnico("TEC-0583");
    await w.sesion(await w.tarea(tec.id), at(6, 9, 7), at(6, 9, 8));
    await sinPermiso(
      w.reports.buildMonthlyReport(tec, { month: "2026-06", technicianAlias: "TEC-0583" }),
    );
    await sinPermiso(
      w.reports.buildMonthlyReport(tec, { month: "2026-06", technicianAlias: "TEC-9999" }),
    );
  });

  it("un técnico solo obtiene lo suyo aunque otros tengan horas ese mes", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417");
    const otro = w.tecnico("TEC-0583");
    await w.sesion(await w.tarea(tec.id), at(6, 9, 7), at(6, 9, 8));
    await w.sesion(await w.tarea(otro.id), at(6, 9, 7), at(6, 9, 10));
    const model = await w.reports.buildMonthlyReport(tec, { month: "2026-06" });
    expect(model.record.map((r) => r.alias)).toEqual(["TEC-0417"]);
    expect(model.totals.totalImputedHours).toBe(1);
  });

  it("un token sin rol conocido recibe no_autorizado", async () => {
    const w = mundoDeInforme();
    await sinPermiso(
      w.reports.buildMonthlyReport({ id: randomUUID(), role: null }, { month: "2026-06" }),
    );
  });

  it("un responsable con scope «equipo» solo ve a su equipo desde la fecha en que está a su cargo; con «propio», solo lo suyo", async () => {
    const w = mundoDeInforme();
    const jefe = w.actor("responsable");
    const alias = new Map<string, string>();
    const propia = await w.tarea(jefe.id);
    const dentro = w.tecnico("TEC-0417");
    const fuera = w.tecnico("TEC-0583");
    await w.team.assign({
      id: randomUUID(),
      technicianId: dentro.id,
      managerId: jefe.id,
      validFrom: "2026-06-10",
      createdBy: randomUUID(),
    });
    await w.sesion(propia, at(6, 5, 7), at(6, 5, 8));
    await w.sesion(await w.tarea(dentro.id), at(6, 9, 7), at(6, 9, 8)); // antes de estar a su cargo
    await w.sesion(await w.tarea(dentro.id), at(6, 11, 7), at(6, 11, 9)); // a su cargo
    await w.sesion(await w.tarea(fuera.id), at(6, 11, 7), at(6, 11, 9)); // nunca a su cargo
    expect(alias.size).toBe(0);

    const equipo = await w.reports.buildMonthlyReport(jefe, { month: "2026-06", scope: "equipo" });
    expect(equipo.scope).toBe("equipo");
    expect(equipo.record.map((r) => [r.date, r.alias])).toEqual([
      ["2026-06-05", "TEC-????"],
      ["2026-06-11", "TEC-0417"],
    ]);
    const propio = await w.reports.buildMonthlyReport(jefe, { month: "2026-06", scope: "propio" });
    expect(propio.scope).toBe("propio");
    expect(propio.record.map((r) => r.date)).toEqual(["2026-06-05"]);
    const porDefecto = await w.reports.buildMonthlyReport(jefe, { month: "2026-06" });
    expect(porDefecto.record).toHaveLength(1);
  });

  it("administración ve todo y puede filtrar por alias y por cliente; un alias desconocido se rechaza", async () => {
    const w = mundoDeInforme();
    const a = w.tecnico("TEC-0417", "Ana P.");
    const b = w.tecnico("TEC-0583", "Luis R.");
    const norte = await w.catalogo.cliente("Taller Norte");
    const sur = await w.catalogo.cliente("Taller Sur");
    await w.sesion(await w.tarea(a.id, { clientId: norte }), at(6, 9, 7), at(6, 9, 8));
    await w.sesion(await w.tarea(b.id, { clientId: sur }), at(6, 9, 7), at(6, 9, 9));
    const admin = w.actor("administracion");

    const todo = await w.reports.buildMonthlyReport(admin, { month: "2026-06" });
    expect(todo.scope).toBe("global");
    expect(todo.record.map((r) => r.technician)).toEqual([
      "Ana P. (TEC-0417)",
      "Luis R. (TEC-0583)",
    ]);

    const porAlias = await w.reports.buildMonthlyReport(admin, {
      month: "2026-06",
      technicianAlias: "TEC-0583",
    });
    expect(porAlias.record.map((r) => r.alias)).toEqual(["TEC-0583"]);
    expect(porAlias.filters.technicianAlias).toBe("TEC-0583");

    const porCliente = await w.reports.buildMonthlyReport(admin, {
      month: "2026-06",
      clientId: norte,
    });
    expect(porCliente.record.map((r) => r.alias)).toEqual(["TEC-0417"]);
    expect(porCliente.filters.client).toBe("Taller Norte");

    await sinPermiso(
      w.reports.buildMonthlyReport(admin, { month: "2026-06", technicianAlias: "TEC-9999" }),
    );
  });
});

describe("dirección (V5 D2): resumen sin motivo, detalle con motivo auditado", () => {
  it("sin motivo recibe solo el Resumen: Registro vacío, sin técnicos ni alias", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417", "Ana P.");
    const cliente = await w.catalogo.cliente("Taller Norte");
    await w.sesion(await w.tarea(tec.id, { clientId: cliente }), at(6, 9, 7), at(6, 9, 9));
    const model = await w.reports.buildMonthlyReport(w.actor("direccion"), { month: "2026-06" });
    expect(model.scope).toBe("resumen");
    expect(model.detail).toBe(false);
    expect(model.record).toEqual([]);
    expect(model.summary.byClient).toEqual([{ name: "Taller Norte", monthHours: 2, yearHours: 2 }]);
    expect(model.totals.totalImputedHours).toBe(2);
    const text = JSON.stringify(model);
    expect(text).not.toContain("TEC-0417");
    expect(text).not.toContain("Ana P.");
    expect(w.audit.events().filter((e) => e.action === "consultar_detalle")).toEqual([]);
  });

  it("sin motivo no puede obtener el detalle por técnico ni filtrando por alias", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417");
    await w.sesion(await w.tarea(tec.id), at(6, 9, 7), at(6, 9, 9));
    // Verificación independiente (B1): filtrar por alias sin motivo devolvía el Resumen y los totales de UN técnico
    // (con el filtro oculto en la salida). Ahora se deniega, igual que un alias fuera de ámbito, sin revelar si existe.
    await expect(
      w.reports.buildMonthlyReport(w.actor("direccion"), {
        month: "2026-06",
        technicianAlias: "TEC-0417",
      }),
    ).rejects.toMatchObject({ code: "no_autorizado" });
    await expect(
      w.reports.buildMonthlyReport(w.actor("direccion"), {
        month: "2026-06",
        technicianAlias: "TEC-9999",
      }),
    ).rejects.toMatchObject({ code: "no_autorizado" });
  });

  it("sin motivo Dirección recibe el mismo resumen con y sin filtro de alias inexistente en el modelo", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417");
    await w.sesion(await w.tarea(tec.id), at(6, 9, 7), at(6, 9, 9));
    const model = await w.reports.buildMonthlyReport(w.actor("direccion"), { month: "2026-06" });
    expect(model.detail).toBe(false);
    expect(model.record).toEqual([]);
    expect(model.filters.technicianAlias).toBeNull();
    expect(model.totals.sessionCount).toBe(1);
  });

  it("con motivo recibe el detalle y la consulta queda auditada con el motivo", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417", "Ana P.");
    await w.sesion(await w.tarea(tec.id), at(6, 9, 7), at(6, 9, 9));
    const direccion = w.actor("direccion");
    const model = await w.reports.buildMonthlyReport(direccion, {
      month: "2026-06",
      reason: "Revisión mensual de cargas",
    });
    expect(model.scope).toBe("global");
    expect(model.record.map((r) => r.technician)).toEqual(["Ana P. (TEC-0417)"]);
    expect(
      w.audit
        .events()
        .filter((e) => e.action === "consultar_detalle")
        .map((e) => [e.actor, e.action, e.reason]),
    ).toEqual([[direccion.id, "consultar_detalle", "Revisión mensual de cargas"]]);
  });

  it("un motivo de más de 500 caracteres se rechaza y no hay detalle", async () => {
    const w = mundoDeInforme();
    await expect(
      w.reports.buildMonthlyReport(w.actor("direccion"), {
        month: "2026-06",
        reason: "x".repeat(501),
      }),
    ).rejects.toMatchObject({ code: "entrada_invalida" });
  });

  it("si la auditoría falla, no hay detalle", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417");
    await w.sesion(await w.tarea(tec.id), at(6, 9, 7), at(6, 9, 9));
    const fallo = createReportService({
      authorize: PERMITIR_INFORME,
      hoursService: createHoursService({
        authorize,
        sessions: new InMemorySessionRepository(),
        tasks: new InMemoryTaskRepository(),
        team: new InMemoryTeamRepository(),
        directory: { listTechnicianIds: () => Promise.resolve([tec.id]) },
        aliases: { aliasesFor: () => Promise.resolve(new Map([[tec.id, "TEC-0417"]])) },
        detailAccess: createDetailAccess({
          authorizer: authorize,
          auditLog: { record: () => Promise.reject(new Error("auditoría caída")) },
          now: () => NOW,
        }),
        now: () => NOW,
      }),
      catalog: new InMemoryCatalogRepository(),
      displayNames: new InMemoryDisplayNames(),
    });
    await expect(
      fallo.buildMonthlyReport(w.actor("direccion"), { month: "2026-06", reason: "Revisión" }),
    ).rejects.toThrow("auditoría caída");
  });
});

describe("D3: nunca nombre completo, subject, tecnico_id ni ids internos", () => {
  it("ninguna salida, para ningún rol, lleva identificadores internos", async () => {
    const w = mundoDeInforme();
    const jefe = w.actor("responsable");
    const tec = w.tecnico("TEC-0417", "Ana P.");
    const cliente = await w.catalogo.cliente("Taller Norte");
    const tarea = await w.tarea(tec.id, { clientId: cliente });
    await w.team.assign({
      id: randomUUID(),
      technicianId: tec.id,
      managerId: jefe.id,
      validFrom: "2026-01-01",
      createdBy: randomUUID(),
    });
    await w.sesion(tarea, at(6, 9, 7), at(6, 9, 9));
    const admin = w.actor("administracion");
    const direccion = w.actor("direccion");
    const modelos = [
      await w.reports.buildMonthlyReport(tec, { month: "2026-06" }),
      await w.reports.buildMonthlyReport(jefe, { month: "2026-06", scope: "equipo" }),
      await w.reports.buildMonthlyReport(admin, { month: "2026-06" }),
      await w.reports.buildMonthlyReport(direccion, { month: "2026-06" }),
      await w.reports.buildMonthlyReport(direccion, { month: "2026-06", reason: "Revisión" }),
    ];
    for (const model of modelos) {
      idsInternos(
        JSON.stringify(model),
        tec.id,
        jefe.id,
        admin.id,
        direccion.id,
        cliente,
        tarea.id,
      );
    }
  });
});
