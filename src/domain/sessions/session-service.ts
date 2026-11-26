// Servicio de sesiones de trabajo (Parte 12). No importa nada de mcp-use, de PostgreSQL, de Zod ni de
// src/security/. Cada operación pregunta primero a la función de autorización (la única que decide permisos)
// y solo después toca el repositorio, siempre dentro del ámbito del propio técnico (D8): una sesión o tarea
// ajena y una que no existe responden igual, «no encontrada».
//
// La hora de inicio y de fin la pone SIEMPRE este servicio con su reloj (hora del servidor, S2/S6.1): ninguna
// operación admite una hora externa al iniciar o parar.
import { randomUUID } from "node:crypto";
import type { ChangeEvent } from "../audit-changes.ts";
import type { Action, AccessRequest, Authorize, Role } from "../authorization.ts";
import { DomainError } from "../errors.ts";
import type { TaskRepository } from "../task-repository.ts";
import {
  MAX_OPEN_SESSIONS,
  MAX_SESSION_MS,
  type SessionCorrection,
  type WorkSession,
} from "./session.ts";
import {
  sessionChange,
  sessionDeletion,
  type SessionRecordedChange,
} from "./session-change-record.ts";
import type { SessionRepository } from "./session-repository.ts";

// Quien actúa: identificador interno y rol, tomados del contexto autenticado del servidor (nunca de argumentos).
export interface SessionActor {
  readonly id: string;
  readonly role: Role | null;
}

// Entrada de iniciar y parar: solo la tarea. No hay campo de hora: la hora es siempre la del servidor.
export interface SessionTaskInput {
  readonly taskId: string;
}

export interface SessionServiceDeps {
  readonly authorize: Authorize;
  // Dice si se pueden modificar sesiones de la fecha (D11, cierre de mes): es el `monthOpen` de `authorize`.
  readonly isMonthOpen: (date: Date) => Promise<boolean>;
  readonly sessions: SessionRepository;
  // Solo se usa para comprobar que la tarea es del técnico y no está borrada.
  readonly tasks: Pick<TaskRepository, "findActiveById">;
  // Reloj y generador de identificadores inyectables, para pruebas deterministas.
  readonly now?: () => Date;
  readonly newId?: () => string;
}

type Operation = "iniciar" | "parar" | "corregir" | "anular";

// Acción de la matriz de roles a la que corresponde cada operación (como en el servicio de tareas).
const ACTION_OF: Record<Operation, Action> = {
  iniciar: "crear",
  parar: "corregir",
  corregir: "corregir",
  anular: "borrar",
};

const invalid = (message: string): DomainError => new DomainError("entrada_invalida", message);

const validDate = (value: unknown): value is Date =>
  value instanceof Date && Number.isFinite(value.getTime());

const taskNotFound = (): DomainError => new DomainError("no_encontrada", "La tarea no existe.");
const sessionNotFound = (): DomainError =>
  new DomainError("no_encontrada", "No hay una sesión en marcha para esa tarea.");

export function createSessionService(deps: SessionServiceDeps) {
  const now = deps.now ?? (() => new Date());
  const newId = deps.newId ?? randomUUID;

  function allowed(actor: SessionActor, operation: Operation, monthOpen: boolean): boolean {
    const request: AccessRequest = {
      role: actor.role,
      action: ACTION_OF[operation],
      relation: "propio",
      monthOpen,
    };
    return deps.authorize(request).allowed;
  }

  function deny(): never {
    throw new DomainError("no_autorizado", "No tienes permiso para esta operación.");
  }

  // Primer paso: ¿puede este rol hacerlo con el mes abierto? Si ni así, se deniega antes de consultar nada.
  function gate(actor: SessionActor, operation: Operation): void {
    if (!allowed(actor, operation, true)) deny();
  }

  // Segundo paso: con el estado real del mes de la fecha del dato (D11). Cerrado: mismo error genérico.
  async function confirm(actor: SessionActor, operation: Operation, date: Date): Promise<void> {
    if (!allowed(actor, operation, await deps.isMonthOpen(date))) deny();
  }

  // Busca la sesión propia para escribirla: primero el rol y, con la sesión encontrada, el mes de su inicio
  // (D11). Si no está (ajena, anulada o inexistente), «no encontrada».
  async function findOwnedForWrite(
    actor: SessionActor,
    operation: Operation,
    sessionId: string,
  ): Promise<WorkSession> {
    gate(actor, operation);
    const session = await deps.sessions.findActiveById(sessionId, actor.id);
    if (session === null) throw sessionNotFound();
    await confirm(actor, operation, session.startedAt);
    return session;
  }

  // Fin posterior al inicio y ninguna fecha en el futuro respecto al reloj del servidor.
  function validateInstants(startedAt: unknown, endedAt: unknown, current: Date): void {
    if (!validDate(startedAt) || (endedAt !== null && !validDate(endedAt))) {
      throw invalid("La fecha no es válida.");
    }
    if (
      startedAt.getTime() > current.getTime() ||
      (endedAt !== null && endedAt.getTime() > current.getTime())
    ) {
      throw invalid("La fecha no puede estar en el futuro.");
    }
    if (endedAt !== null && endedAt.getTime() <= startedAt.getTime()) {
      throw invalid("El fin debe ser posterior al inicio.");
    }
  }

  // Tope de duración (verificador, B3): una errata en el año del inicio haría que cada consulta de horas
  // recorriera décadas día a día y bloqueara el servidor para todos. Se comprueba DESPUÉS del mes abierto, para
  // que una denegación por mes cerrado siga ganando a un error de entrada.
  function validateDuration(startedAt: Date, endedAt: Date | null, current: Date): void {
    const finish = endedAt ?? current;
    if (finish.getTime() - startedAt.getTime() > MAX_SESSION_MS) {
      throw invalid("Una sesión no puede durar más de 7 días.");
    }
  }

  function auditEvent(
    actor: SessionActor,
    action: "corregir" | "borrar",
    session: WorkSession,
    change: SessionRecordedChange,
  ): ChangeEvent {
    return {
      occurredAt: session.updatedAt,
      actor: actor.id,
      action,
      resourceType: "sesion",
      resource: session.id,
      before: change.before,
      after: change.after,
      reason: null,
      correlation: null,
    };
  }

  return {
    // La sesión se construye solo con la tarea de la entrada: la hora, el propietario y el id los pone el
    // sistema, y cualquier otro campo que llegue se ignora.
    async start(actor: SessionActor, input: SessionTaskInput): Promise<WorkSession> {
      gate(actor, "iniciar");
      const task = await deps.tasks.findActiveById(input.taskId, actor.id);
      if (task === null) throw taskNotFound();
      const startedAt = now();
      await confirm(actor, "iniciar", startedAt);
      const session: WorkSession = {
        id: newId(),
        taskId: task.id,
        ownerId: actor.id,
        startedAt,
        endedAt: null,
        createdAt: startedAt,
        updatedAt: startedAt,
        deletedAt: null,
      };
      // Contar e insertar es una sola operación atómica del repositorio (dos peticiones simultáneas no pueden
      // superar el límite) y una tarea ya en marcha devuelve su sesión abierta (idempotente).
      const result = await deps.sessions.startWithinLimit(session, MAX_OPEN_SESSIONS);
      if (result.kind === "limit") {
        throw new DomainError(
          "limite_alcanzado",
          "Ya tienes dos tareas en marcha. Para una tercera, para antes una de ellas.",
        );
      }
      return result.session;
    },

    async stop(actor: SessionActor, input: SessionTaskInput): Promise<WorkSession> {
      gate(actor, "parar");
      const open = await deps.sessions.findOpenByTask(input.taskId, actor.id);
      if (open === null) throw sessionNotFound();
      await confirm(actor, "parar", open.startedAt);
      // El fin es la hora del servidor; si el reloj no avanzó (o retrocedió), queda 1 ms tras el inicio para
      // que nunca haya un fin igual o anterior al inicio.
      const endedAt = new Date(Math.max(now().getTime(), open.startedAt.getTime() + 1));
      const closed: WorkSession = { ...open, endedAt, updatedAt: endedAt };
      if (!(await deps.sessions.close(closed))) throw sessionNotFound();
      return closed;
    },

    // Corrección de una sesión propia (S4, S8): solo cambia el inicio y/o el fin; cualquier otro campo que
    // llegue se ignora. El cambio y su auditoría (valor anterior y nuevo) son una sola transacción del
    // repositorio, que además comprueba bajo bloqueo que no queden más de 2 sesiones simultáneas.
    async correct(
      actor: SessionActor,
      sessionId: string,
      changes: SessionCorrection,
    ): Promise<WorkSession> {
      const before = await findOwnedForWrite(actor, "corregir", sessionId);
      const startedAt = changes.startedAt ?? before.startedAt;
      const endedAt = changes.endedAt ?? before.endedAt;
      validateInstants(startedAt, endedAt, now());
      const sameInstants =
        startedAt.getTime() === before.startedAt.getTime() &&
        endedAt?.getTime() === before.endedAt?.getTime();
      if (sameInstants) return before;
      // La nueva fecha de inicio también debe caer en un mes abierto.
      if (startedAt.getTime() !== before.startedAt.getTime()) {
        await confirm(actor, "corregir", startedAt);
      }
      validateDuration(startedAt, endedAt, now());
      const after: WorkSession = { ...before, startedAt, endedAt, updatedAt: now() };
      const change = sessionChange(before, after);
      if (change === null) return before;
      const result = await deps.sessions.correctWithinLimit(
        after,
        auditEvent(actor, "corregir", after, change),
        MAX_OPEN_SESSIONS,
      );
      if (result === "not_found") throw sessionNotFound();
      if (result === "limit") {
        throw new DomainError(
          "limite_alcanzado",
          "Esa corrección dejaría más de dos tareas en marcha a la vez.",
        );
      }
      return after;
    },

    // Comprobación previa a anular: la capa MCP la usa antes de emitir el permiso de un solo uso, para no
    // emitirlo si la política no deja anular (rol, propiedad, mes abierto). No cambia ni audita nada.
    async checkCancel(actor: SessionActor, sessionId: string): Promise<WorkSession> {
      return findOwnedForWrite(actor, "anular", sessionId);
    },

    // Anulación (borrado lógico) de una sesión propia, con auditoría en la misma transacción. El permiso
    // temporal de un solo uso, si se exige, es cosa de la capa MCP.
    async cancel(actor: SessionActor, sessionId: string): Promise<void> {
      const session = await findOwnedForWrite(actor, "anular", sessionId);
      const deletedAt = now();
      const deleted: WorkSession = { ...session, deletedAt, updatedAt: deletedAt };
      const event = auditEvent(actor, "borrar", deleted, sessionDeletion(session));
      if (!(await deps.sessions.deleteAudited(deleted, event))) throw sessionNotFound();
    },
  };
}

export type SessionService = ReturnType<typeof createSessionService>;
