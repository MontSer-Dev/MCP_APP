// Ayudas de las pruebas de las herramientas del informe mensual (Parte 13): un «mundo» con repositorios en
// memoria, el servicio de horas y el de informes reales, y un servidor con `generar_informe` y
// `descargar_informe` cuyo llamante lo decide la prueba. La autorización es la función `authorize` real.
// Datos SINTÉTICOS: ids con randomUUID(), alias TEC-0001.
import { randomUUID } from "node:crypto";
import readXlsxFile from "read-excel-file/node";
import type { ChangeEvent } from "../../src/domain/audit-changes.ts";
import type { Role } from "../../src/domain/authorization.ts";
import {
  newBlock,
  newBudget,
  newClient,
  newProject,
  newSubclient,
} from "../../src/domain/catalog/entities.ts";
import { createDetailAccess } from "../../src/domain/detail-access.ts";
import { createHoursService } from "../../src/domain/hours/hours-service.ts";
import { createReportService } from "../../src/domain/monthly-report/report-service.ts";
import type { WorkSession } from "../../src/domain/sessions/session.ts";
import type { Task } from "../../src/domain/task.ts";
import type { ReportToolDeps } from "../../src/mcp/report-contracts.ts";
import { createReportDownloads, type ReportGrantPayload } from "../../src/mcp/report-download.ts";
import type { CurrentActor, TaskServer } from "../../src/mcp/tool-scopes.ts";
import { registerDownloadReport } from "../../src/mcp/tools/download-report.ts";
import { registerGenerateReport } from "../../src/mcp/tools/generate-report.ts";
import type { InternalLog } from "../../src/observability/internal-log.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryAuditLog } from "../../src/persistence/in-memory-audit-log.ts";
import { InMemoryCatalogRepository } from "../../src/persistence/in-memory-catalog-repository.ts";
import { InMemoryDisplayNames } from "../../src/persistence/in-memory-display-names.ts";
import { InMemorySessionRepository } from "../../src/persistence/in-memory-session-repository.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { InMemoryTeamRepository } from "../../src/persistence/in-memory-team-repository.ts";
import { authorize } from "../../src/security/authorization.ts";
import { createDownloadGrants } from "../../src/security/download-grants.ts";
import { conToken, servidorProtegido } from "../auth/protected-server.ts";
import { callModern } from "../characterization/mcp-use/harness.ts";
import { texto } from "./tool-harness.ts";

export { texto };

// Viernes 2026-07-03, 09:00 UTC. Junio de 2026: Madrid en UTC+2.
export const AHORA = new Date(Date.UTC(2026, 6, 3, 9, 0));
export const en = (mes: number, dia: number, hora: number, minuto = 0): Date =>
  new Date(Date.UTC(2026, mes - 1, dia, hora, minuto));

export interface Quien {
  readonly id: string;
  readonly role: Role | null;
}

export function mundoDeInforme() {
  const auditChanges = new InMemoryAuditChanges();
  const tasks = new InMemoryTaskRepository(auditChanges);
  const sessions = new InMemorySessionRepository(auditChanges);
  const team = new InMemoryTeamRepository();
  const catalog = new InMemoryCatalogRepository(auditChanges);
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
    detailAccess: createDetailAccess({
      authorizer: authorize,
      auditLog: auditChanges,
      now: () => AHORA,
    }),
    now: () => AHORA,
  });
  const reportService = createReportService({ authorize, hoursService, catalog, displayNames });

  const evento: ChangeEvent = {
    occurredAt: AHORA,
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
      await catalog.insertAudited("cliente", newClient(id, name, AHORA), evento);
      return id;
    },
    async subcliente(clientId: string, name: string): Promise<string> {
      const id = randomUUID();
      await catalog.insertAudited("subcliente", newSubclient(id, clientId, name, AHORA), evento);
      return id;
    },
    async proyecto(name: string): Promise<string> {
      const id = randomUUID();
      await catalog.insertAudited("proyecto", newProject(id, name, null, AHORA), evento);
      return id;
    },
    async bloque(department: string, name: string): Promise<string> {
      const id = randomUUID();
      await catalog.insertAudited("bloque", newBlock(id, department, name, AHORA), evento);
      return id;
    },
    async presupuesto(number: string, clientId: string): Promise<string> {
      const id = randomUUID();
      await catalog.insertBudgetAudited(newBudget(id, number, clientId, null, AHORA), evento);
      return id;
    },
  };

  const tecnico = (alias: string, displayName?: string): Quien => {
    const id = randomUUID();
    aliases.set(id, alias);
    owners.add(id);
    if (displayName !== undefined) displayNames.set(id, displayName);
    return { id, role: "tecnico" };
  };
  const actor = (role: Role | null): Quien => ({ id: randomUUID(), role });

  async function tarea(ownerId: string, cambios: Partial<Task> = {}): Promise<Task> {
    const task: Task = {
      id: randomUUID(),
      ownerId,
      title: "Tarea sintética",
      description: null,
      priority: "media",
      status: "pendiente",
      dueDate: null,
      createdAt: en(5, 1, 8),
      updatedAt: en(5, 1, 8),
      deletedAt: null,
      ...cambios,
    };
    await tasks.insert(task);
    return task;
  }
  async function sesion(task: Task, inicio: Date, fin: Date | null): Promise<WorkSession> {
    const session: WorkSession = {
      id: randomUUID(),
      taskId: task.id,
      ownerId: task.ownerId,
      startedAt: inicio,
      endedAt: fin,
      createdAt: inicio,
      updatedAt: inicio,
      deletedAt: null,
    };
    await sessions.startWithinLimit(session, 10);
    return session;
  }
  return {
    auditChanges,
    hoursService,
    reportService,
    team,
    displayNames,
    catalogo,
    tecnico,
    actor,
    tarea,
    sesion,
  };
}

export type MundoDeInforme = ReturnType<typeof mundoDeInforme>;

// Qué descargas y qué identidad corresponden a cada servidor de pruebas (para abrir el enlace como lo haría el navegador).
const descargasDe = new WeakMap<
  TaskServer,
  { readonly downloads: ReturnType<typeof createReportDownloads>; readonly actual: CurrentActor }
>();

export interface OpcionesDeServidor {
  readonly internalLog?: InternalLog;
  readonly auditChanges?: ReportToolDeps["auditChanges"];
  // Sustituye el servicio de informes (pruebas de límites con un modelo enorme sin crear miles de sesiones).
  readonly reportService?: ReportToolDeps["reportService"];
}

// Servidor con las dos herramientas. `quien` puede ser una función para cambiar de identidad o de rol entre
// llamadas (equivalente de la prueba 7 con la opción A). La vista se declara ya «construida».
export function servidorDeInforme(
  mundo: MundoDeInforme,
  quien: Quien | (() => Quien),
  opciones: OpcionesDeServidor = {},
): {
  server: TaskServer;
  audit: InMemoryAuditLog;
  downloads: ReturnType<typeof createReportDownloads>;
} {
  const audit = new InMemoryAuditLog();
  const currentActor: CurrentActor = () =>
    Promise.resolve(typeof quien === "function" ? quien() : quien);
  // Descarga por enlace de un solo uso: el subject de la identidad simulada ES el id interno de la persona.
  const reportService = opciones.reportService ?? mundo.reportService;
  const auditChanges = opciones.auditChanges ?? mundo.auditChanges;
  const downloads = createReportDownloads({
    grants: createDownloadGrants<ReportGrantPayload>({ ttlMs: 60_000 }),
    reportService,
    auditChanges,
    resolveInternalId: (identidad) => Promise.resolve(identidad.subject),
    now: () => AHORA,
    ttlSeconds: 60,
  });
  const deps: ReportToolDeps = {
    reportService,
    downloads,
    publicBaseUrl: "https://localhost",
    currentActor,
    audit,
    auditChanges,
    now: () => AHORA,
    ...(opciones.internalLog === undefined ? {} : { internalLog: opciones.internalLog }),
  };
  const server = servidorProtegido();
  registerGenerateReport(server, deps);
  registerDownloadReport(server, deps);
  server.__primeViews({ "informe-mensual": { kind: "inline", js: "", css: "" } });
  descargasDe.set(server, { downloads, actual: currentActor });
  return { server, audit, downloads };
}

export interface ResultadoDeInforme {
  readonly content: { readonly type: string; readonly text: string }[];
  readonly structuredContent?: unknown;
  readonly _meta?: Record<string, unknown>;
  readonly isError?: boolean;
}

export async function llamarInforme(
  server: TaskServer,
  name: string,
  args: Record<string, unknown>,
  token: { authorization: string } = conToken(),
): Promise<ResultadoDeInforme> {
  const { message } = await callModern(
    server,
    "tools/call",
    { name, arguments: args },
    name,
    token,
  );
  const result = (message as { result?: ResultadoDeInforme }).result;
  if (result === undefined) throw new Error(`Sin resultado de ${name}: ${JSON.stringify(message)}`);
  return result;
}

// El archivo de una descarga: abre el enlace que devolvió `descargar_informe` como lo haría el navegador tras el inicio de
// sesión (la identidad es la de quien pidió el enlace) y devuelve los bytes del .xlsx.
export async function archivoDe(
  server: TaskServer,
  resultado: ResultadoDeInforme,
  quien?: Quien,
): Promise<Buffer> {
  const contexto = descargasDe.get(server);
  if (contexto === undefined) throw new Error("Servidor sin descargas.");
  const enlace = (resultado.structuredContent as { enlace?: unknown } | undefined)?.enlace;
  if (typeof enlace !== "string") throw new Error("Sin enlace en la respuesta.");
  const codigo = enlace.slice(enlace.lastIndexOf("/") + 1);
  const persona = quien ?? (await contexto.actual({}));
  const entrega = await contexto.downloads.deliver(codigo, {
    issuer: "https://localhost/auth/realms/mcp-app",
    subject: persona.id,
  });
  if (entrega === null) throw new Error("El enlace no entregó nada.");
  return Buffer.from(entrega.bytes);
}

export type Fila = readonly (string | number | boolean | Date | null | undefined)[];

// Hojas del libro: nombre → filas (la primera es la cabecera).
export async function hojasDe(archivo: Buffer): Promise<Map<string, Fila[]>> {
  const hojas = await readXlsxFile(archivo);
  return new Map(hojas.map((hoja) => [hoja.sheet, hoja.data as Fila[]]));
}
