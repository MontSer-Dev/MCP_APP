// Ayudas comunes de las pruebas de las herramientas de horas (Parte 12): un «mundo» con repositorios en memoria
// y los servicios reales de horas y de tareas, y un servidor con las tres herramientas cuyo llamante tiene el
// rol indicado. La autorización es la función `authorize` real; solo las PRUEBAS la importan. Datos sintéticos.
import { randomUUID } from "node:crypto";
import type { Role } from "../../src/domain/authorization.ts";
import { createDetailAccess } from "../../src/domain/detail-access.ts";
import { createHoursService } from "../../src/domain/hours/hours-service.ts";
import type { WorkSession } from "../../src/domain/sessions/session.ts";
import type { Task } from "../../src/domain/task.ts";
import { createTaskService } from "../../src/domain/task-service.ts";
import type { HoursToolDeps } from "../../src/mcp/hours-contracts.ts";
import { createNameLookup } from "../../src/mcp/tools/hours-names.ts";
import type { TaskServer } from "../../src/mcp/tool-scopes.ts";
import { registerMyTeam } from "../../src/mcp/tools/my-team.ts";
import { registerMyWork } from "../../src/mcp/tools/my-work.ts";
import { registerQueryHours } from "../../src/mcp/tools/query-hours.ts";
import type { InternalLog } from "../../src/observability/internal-log.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryAuditLog } from "../../src/persistence/in-memory-audit-log.ts";
import { InMemorySessionRepository } from "../../src/persistence/in-memory-session-repository.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { InMemoryTeamRepository } from "../../src/persistence/in-memory-team-repository.ts";
import { authorize } from "../../src/security/authorization.ts";
import { conToken, servidorProtegido } from "../auth/protected-server.ts";
import { callModern } from "../characterization/mcp-use/harness.ts";
import { llamar, texto } from "./tool-harness.ts";

export { llamar, texto };

// Identificadores internos sintéticos (nunca deben salir hacia el modelo).
export const TECNICO_ID = "8e4b2d7a-1c53-4a96-9d0e-6f3a7b1c5d82";
export const OTRO_ID = "2f7d9c1e-4b86-4e3a-a5d0-9c1b3e7f6a48";
export const RESPONSABLE_ID = "5c1a7e3b-9d24-4f68-8b0a-3e6d9f1c2a75";
export const CLIENTE_A = "a1000000-0000-4000-8000-000000000001";
export const CLIENTE_B = "a1000000-0000-4000-8000-000000000002";
export const PRESUPUESTO_A = "a3000000-0000-4000-8000-000000000001";

// Jueves 2026-06-11, 12:00 UTC (14:00 en Madrid, horario de verano).
export const AHORA = new Date(Date.UTC(2026, 5, 11, 12, 0));
export const en = (dia: number, hora: number, minuto = 0): Date =>
  new Date(Date.UTC(2026, 5, dia, hora, minuto));

export const idDeTarea = (n: number): string => `a000000${String(n)}-bbbb-4ccc-8ddd-eeeeeeeeeeee`;

export const codigoDe = (resultado: { readonly structuredContent?: unknown }): unknown =>
  (resultado.structuredContent as { codigo?: unknown } | undefined)?.codigo;

export function mundoDeHoras() {
  const auditChanges = new InMemoryAuditChanges();
  const tasks = new InMemoryTaskRepository(auditChanges);
  const sessions = new InMemorySessionRepository(auditChanges);
  const team = new InMemoryTeamRepository();
  const aliases = new Map<string, string>();
  const owners = new Set<string>();
  const reloj = { ahora: AHORA };
  // Nombres de catálogo sintéticos por id (clientes, subclientes, proyectos, bloques) y números de presupuesto.
  const nombresDeCatalogo = new Map<string, string>();
  const nombrar = (id: string, nombre: string): void => {
    nombresDeCatalogo.set(id, nombre);
  };
  const names = createNameLookup({
    tasks,
    catalog: {
      find: (_kind, id) => {
        const name = nombresDeCatalogo.get(id);
        return Promise.resolve(name === undefined ? null : { name });
      },
      findBudget: (id) => {
        const number = nombresDeCatalogo.get(id);
        return Promise.resolve(number === undefined ? null : { number });
      },
    },
  });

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
      now: () => reloj.ahora,
    }),
    now: () => reloj.ahora,
  });
  const taskService = createTaskService({
    authorize,
    isMonthOpen: () => Promise.resolve(true),
    repository: tasks,
    now: () => reloj.ahora,
  });

  // Un técnico con alias (D5) conocido por el directorio.
  const tecnico = (id: string, alias: string): string => {
    aliases.set(id, alias);
    owners.add(id);
    return id;
  };

  async function tarea(
    n: number,
    ownerId: string = TECNICO_ID,
    cambios: Partial<Task> = {},
  ): Promise<Task> {
    const task: Task = {
      id: idDeTarea(n),
      ownerId,
      title: `Tarea sintética ${String(n)}`,
      description: null,
      priority: "media",
      status: "pendiente",
      dueDate: null,
      createdAt: en(1, 8, n),
      updatedAt: en(1, 8, n),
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
    tasks,
    sessions,
    team,
    reloj,
    nombrar,
    names,
    hoursService,
    taskService,
    tecnico,
    tarea,
    sesion,
  };
}

export type MundoDeHoras = ReturnType<typeof mundoDeHoras>;

// Servidor con las tres herramientas; quien llama tiene el rol dado (null: token sin rol conocido). Las dos
// vistas de los widgets se declaran ya «construidas» (como `lista-tareas` en las demás pruebas): mcp-use falla
// al montar una herramienta con vista si la vista no está preparada.
export function servidorDeHoras(
  mundo: MundoDeHoras,
  role: Role | null,
  opciones: { readonly subject?: string; readonly internalLog?: InternalLog } = {},
): TaskServer {
  const deps: HoursToolDeps = {
    hoursService: mundo.hoursService,
    taskService: mundo.taskService,
    names: mundo.names,
    currentActor: () => Promise.resolve({ id: opciones.subject ?? TECNICO_ID, role }),
    audit: new InMemoryAuditLog(),
    now: () => mundo.reloj.ahora,
    ...(opciones.internalLog === undefined ? {} : { internalLog: opciones.internalLog }),
  };
  const server = servidorProtegido();
  registerQueryHours(server, deps);
  registerMyWork(server, deps);
  registerMyTeam(server, deps);
  server.__primeViews({
    "mi-trabajo": { kind: "inline", js: "", css: "" },
    "mi-equipo": { kind: "inline", js: "", css: "" },
  });
  return server;
}

// Herramientas que ve una llamada tools/list con un token válido, con sus anotaciones.
export async function herramientasListadas(server: TaskServer): Promise<
  readonly {
    readonly name: string;
    readonly annotations?: { readonly readOnlyHint?: boolean };
    readonly _meta?: { readonly ui?: { readonly resourceUri?: string } };
  }[]
> {
  const { message } = await callModern(server, "tools/list", {}, undefined, conToken());
  const tools = (message as { result?: { tools?: unknown } }).result?.tools;
  if (!Array.isArray(tools)) throw new Error("tools/list sin herramientas");
  return tools as { name: string }[];
}
