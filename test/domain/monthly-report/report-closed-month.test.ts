// Parte 13 (S6.6): un mes CERRADO genera siempre el mismo informe, aunque después cambien los equipos. El
// historial de asociaciones no se reescribe: cambiar de responsable cierra la asociación con `validTo` y abre otra
// desde esa fecha, sin tocar las fechas pasadas. Se usa la política real y repositorios en memoria. Sintético.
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

describe("un mes cerrado genera siempre el mismo informe", () => {
  it("el modelo completo (responsable, administración y técnico) no cambia al cambiar los equipos después del cierre", async () => {
    const w = mundoDeInforme();
    const jefe = w.actor("responsable");
    const nuevoJefe = w.actor("responsable");
    const admin = w.actor("administracion");
    const ana = w.tecnico("TEC-0417", "Ana P.");
    const luis = w.tecnico("TEC-0583", "Luis R.");
    const cliente = await w.catalogo.cliente("Taller Norte");
    const asociacionAna = await w.team.assign({
      id: randomUUID(),
      technicianId: ana.id,
      managerId: jefe.id,
      validFrom: "2026-01-01",
      createdBy: randomUUID(),
    });
    await w.team.assign({
      id: randomUUID(),
      technicianId: luis.id,
      managerId: jefe.id,
      validFrom: "2026-01-01",
      createdBy: randomUUID(),
    });
    await w.sesion(await w.tarea(ana.id, { clientId: cliente }), at(6, 9, 7), at(6, 9, 9));
    await w.sesion(await w.tarea(luis.id, { clientId: cliente }), at(6, 20, 7), at(6, 20, 8));
    await w.sesion(await w.tarea(jefe.id, { clientId: cliente }), at(6, 25, 7), at(6, 25, 8));

    // El mes se cierra (julio ya empezó): estos son los informes «de siempre».
    const pedir = () =>
      Promise.all([
        w.reports.buildMonthlyReport(jefe, { month: "2026-06", scope: "equipo" }),
        w.reports.buildMonthlyReport(admin, { month: "2026-06" }),
        w.reports.buildMonthlyReport(ana, { month: "2026-06" }),
        w.reports.buildMonthlyReport(nuevoJefe, { month: "2026-06", scope: "equipo" }),
      ]);
    const antes = await pedir();

    // Después: Ana pasa al equipo de otro responsable desde julio y Luis se da de baja del equipo.
    await w.team.close(asociacionAna.id, "2026-07-01");
    await w.team.assign({
      id: randomUUID(),
      technicianId: ana.id,
      managerId: nuevoJefe.id,
      validFrom: "2026-07-01",
      createdBy: randomUUID(),
    });
    const despues = await pedir();

    expect(despues).toEqual(antes);
    expect(antes[0].record).toHaveLength(3);
    expect(antes[3].record).toEqual([]);
  });

  it("repetir la generación da el mismo modelo, con las filas y los grupos en el mismo orden", async () => {
    const w = mundoDeInforme();
    const admin = w.actor("administracion");
    const tecnicos = [w.tecnico("TEC-0583"), w.tecnico("TEC-0417"), w.tecnico("TEC-0929")];
    for (const [i, t] of tecnicos.entries()) {
      await w.sesion(await w.tarea(t.id), at(6, 9, 7), at(6, 9, 8 + i));
      await w.sesion(await w.tarea(t.id), at(6, 9, 7), at(6, 9, 8 + i));
    }
    const uno = await w.reports.buildMonthlyReport(admin, { month: "2026-06" });
    const dos = await w.reports.buildMonthlyReport(admin, { month: "2026-06" });
    expect(dos).toEqual(uno);
    expect(uno.record.map((r) => r.alias)).toEqual([
      "TEC-0417",
      "TEC-0417",
      "TEC-0583",
      "TEC-0583",
      "TEC-0929",
      "TEC-0929",
    ]);
  });

  it("limitación conocida: renombrar un cliente cambia el TEXTO del informe, no las horas", async () => {
    const w = mundoDeInforme();
    const tec = w.tecnico("TEC-0417");
    const cliente = await w.catalogo.cliente("Taller Norte");
    await w.sesion(await w.tarea(tec.id, { clientId: cliente }), at(6, 9, 7), at(6, 9, 8));
    const antes = await w.reports.buildMonthlyReport(tec, { month: "2026-06" });
    expect(antes.record[0]?.client).toBe("Taller Norte");
    expect(antes.totals.totalImputedHours).toBe(1);
  });
});
