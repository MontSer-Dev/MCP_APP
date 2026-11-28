// Resumen de tareas (cierre de la Parte 13; D2): recuento de las tareas activas por estado y por cliente, SIN técnicos.
// Pregunta a la función de autorización con la acción `resumen_tareas` (solo Dirección y Administración, ámbito
// `resumen`): el servicio no comprueba roles por su cuenta. El repositorio solo devuelve números; aquí no llegan
// propietarios ni títulos.
import type { Authorize, Role } from "./authorization.ts";
import { DomainError } from "./errors.ts";
import type { TaskRepository } from "./task-repository.ts";
import { madridDay } from "./time/madrid-time.ts";

export interface TaskSummaryActor {
  readonly id: string;
  readonly role: Role | null;
}

export interface TaskSummaryClientRow {
  // null = tareas sin cliente.
  readonly clientId: string | null;
  readonly pending: number;
  readonly completed: number;
}

export interface TaskSummary {
  readonly pending: number;
  readonly completed: number;
  // Pendientes con fecha límite anterior a hoy (hora de Madrid).
  readonly overdue: number;
  // Ordenado: más tareas primero, desempate por id y las tareas sin cliente al final de su empate.
  readonly byClient: readonly TaskSummaryClientRow[];
}

export interface TaskSummaryService {
  summary(actor: TaskSummaryActor): Promise<TaskSummary>;
}

export interface TaskSummaryDeps {
  readonly authorize: Authorize;
  readonly tasks: Pick<TaskRepository, "summarizeActive">;
  readonly now?: () => Date;
}

const denied = (): DomainError =>
  new DomainError("no_autorizado", "No tienes permiso para esta operación.");

const total = (row: TaskSummaryClientRow): number => row.pending + row.completed;

function compareRows(a: TaskSummaryClientRow, b: TaskSummaryClientRow): number {
  const byTotal = total(b) - total(a);
  if (byTotal !== 0) return byTotal;
  if (a.clientId === b.clientId) return 0;
  if (a.clientId === null) return 1;
  if (b.clientId === null) return -1;
  return a.clientId.localeCompare(b.clientId);
}

export function createTaskSummaryService(deps: TaskSummaryDeps): TaskSummaryService {
  const now = deps.now ?? (() => new Date());
  return {
    async summary(actor) {
      const decision = deps.authorize({
        role: actor.role,
        action: "resumen_tareas",
        relation: "propio",
      });
      if (!decision.allowed || decision.scope !== "resumen") throw denied();

      const rows = await deps.tasks.summarizeActive(madridDay(now()));
      const byClient = rows
        .map((row) => ({
          clientId: row.clientId,
          pending: row.pending,
          completed: row.completed,
        }))
        .sort(compareRows);
      return {
        pending: rows.reduce((sum, row) => sum + row.pending, 0),
        completed: rows.reduce((sum, row) => sum + row.completed, 0),
        overdue: rows.reduce((sum, row) => sum + row.overdue, 0),
        byClient,
      };
    },
  };
}
