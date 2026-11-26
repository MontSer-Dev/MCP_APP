// Ayudas comunes de las pruebas de las herramientas de sesiones (Parte 12, T8): un «mundo» con repositorios en
// memoria y el servicio real de sesiones, y un servidor con las cuatro herramientas cuyo llamante tiene el rol
// indicado. La autorización es la función `authorize` real; solo las PRUEBAS la importan. Datos sintéticos.
import type { AuditLog } from "../../src/domain/audit-log.ts";
import type { Role } from "../../src/domain/authorization.ts";
import { createSessionService } from "../../src/domain/sessions/session-service.ts";
import type { SessionService } from "../../src/domain/sessions/session-service.ts";
import type { Task } from "../../src/domain/task.ts";
import type { CancelSessionDeps } from "../../src/mcp/session-contracts.ts";
import { registerCancelSession } from "../../src/mcp/tools/cancel-session.ts";
import { registerCorrectSession } from "../../src/mcp/tools/correct-session.ts";
import { registerStartTask } from "../../src/mcp/tools/start-task.ts";
import { registerStopTask } from "../../src/mcp/tools/stop-task.ts";
import type { TaskServer } from "../../src/mcp/tool-scopes.ts";
import type { InternalLog } from "../../src/observability/internal-log.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryAuditLog } from "../../src/persistence/in-memory-audit-log.ts";
import { InMemorySessionRepository } from "../../src/persistence/in-memory-session-repository.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { authorize } from "../../src/security/authorization.ts";
import { createDeletePermits, type DeletePermits } from "../../src/security/delete-permits.ts";
import { servidorProtegido } from "../auth/protected-server.ts";
import { llamar } from "./tool-harness.ts";

export { llamar };

// Identificadores internos sintéticos (nunca deben salir hacia el modelo).
export const TECNICO_ID = "8e4b2d7a-1c53-4a96-9d0e-6f3a7b1c5d82";
export const OTRO_ID = "2f7d9c1e-4b86-4e3a-a5d0-9c1b3e7f6a48";
export const INICIO = new Date("2026-11-22T09:00:00.000Z");

export const ROLES_SIN_ESCRITURA: readonly (Role | null)[] = [
  "responsable",
  "administracion",
  "direccion",
  null,
];

export const idDeTarea = (n: number): string => `a000000${String(n)}-bbbb-4ccc-8ddd-eeeeeeeeeeee`;

export function mundoDeSesiones(
  opciones: {
    readonly mesAbierto?: () => Promise<boolean>;
    readonly servicio?: (real: SessionService) => SessionService;
  } = {},
) {
  const auditChanges = new InMemoryAuditChanges();
  const tasks = new InMemoryTaskRepository(auditChanges);
  const sessions = new InMemorySessionRepository(auditChanges);
  const reloj = { ahora: INICIO };
  const real = createSessionService({
    authorize,
    isMonthOpen: opciones.mesAbierto ?? (() => Promise.resolve(true)),
    sessions,
    tasks,
    now: () => reloj.ahora,
  });
  const sessionService = opciones.servicio?.(real) ?? real;
  // Almacén de permisos de borrado compartido por todos los servidores del mundo (como en producción), con el
  // mismo reloj controlable que las sesiones: avanzar `reloj.ahora` caduca los permisos.
  const permits = createDeletePermits({ now: () => reloj.ahora });

  // Crea una tarea sintética del propietario y devuelve su identificador.
  async function tarea(n: number, ownerId: string = TECNICO_ID, titulo?: string): Promise<string> {
    const task: Task = {
      id: idDeTarea(n),
      ownerId,
      title: titulo ?? `Tarea sintética ${String(n)}`,
      description: null,
      priority: "media",
      status: "pendiente",
      dueDate: null,
      createdAt: INICIO,
      updatedAt: INICIO,
      deletedAt: null,
    };
    await tasks.insert(task);
    return task.id;
  }

  return { auditChanges, sessions, reloj, sessionService, permits, tarea };
}

export type MundoDeSesiones = ReturnType<typeof mundoDeSesiones>;

// Servidor con las cuatro herramientas; quien llama tiene el rol dado (null: token sin rol conocido).
export function servidorDeSesiones(
  mundo: MundoDeSesiones,
  role: Role | null,
  opciones: {
    readonly subject?: string;
    readonly audit?: AuditLog;
    readonly internalLog?: InternalLog;
    readonly permits?: DeletePermits;
  } = {},
): { server: TaskServer; audit: AuditLog } {
  const audit = opciones.audit ?? new InMemoryAuditLog();
  const deps: CancelSessionDeps = {
    sessionService: mundo.sessionService,
    permits: opciones.permits ?? mundo.permits,
    currentActor: () => Promise.resolve({ id: opciones.subject ?? TECNICO_ID, role }),
    audit,
    now: () => mundo.reloj.ahora,
    ...(opciones.internalLog === undefined ? {} : { internalLog: opciones.internalLog }),
  };
  const server = servidorProtegido();
  registerStartTask(server, deps);
  registerStopTask(server, deps);
  registerCorrectSession(server, deps);
  registerCancelSession(server, deps);
  return { server, audit };
}

export const codigoDe = (resultado: { readonly structuredContent?: unknown }): unknown =>
  (resultado.structuredContent as { codigo?: unknown } | undefined)?.codigo;

export const mensajeDe = (resultado: { readonly structuredContent?: unknown }): unknown =>
  (resultado.structuredContent as { mensaje?: unknown } | undefined)?.mensaje;
