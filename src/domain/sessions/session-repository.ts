// Puerto del repositorio de sesiones de trabajo (Parte 12): lo define el dominio y lo implementan la memoria y
// PostgreSQL. Todas las búsquedas reciben el propietario y filtran en el propio almacenamiento (POL-005):
// nunca se carga una sesión ajena para descartarla después. Las sesiones borradas (anuladas) no se devuelven.
import type { ChangeEvent } from "../audit-changes.ts";
import type { WorkSession } from "./session.ts";

// Resultado de iniciar: la sesión nueva, la que ya estaba abierta en esa tarea (idempotente) o el límite.
export type StartResult =
  | { readonly kind: "started" | "existing"; readonly session: WorkSession }
  | { readonly kind: "limit" };

// Resultado de corregir: aplicada, la sesión ya no está activa o dejaría demasiadas simultáneas.
export type CorrectResult = "applied" | "not_found" | "limit";

export interface SessionRepository {
  // Atómico por técnico: si la tarea ya tiene una sesión abierta la devuelve (`existing`) sin crear otra; si
  // no, y el técnico tiene menos de `max` sesiones abiertas, inserta (`started`); si no, `limit`. Dos
  // iniciaciones simultáneas del mismo técnico nunca dejan más de `max` abiertas.
  startWithinLimit(session: WorkSession, max: number): Promise<StartResult>;
  // La sesión con ese id si es del propietario y no está anulada; si no, null.
  findActiveById(id: string, ownerId: string): Promise<WorkSession | null>;
  // La sesión abierta de esa tarea si es del propietario; si no, null.
  findOpenByTask(taskId: string, ownerId: string): Promise<WorkSession | null>;
  // De esas tareas, las que el propietario ha empezado alguna vez: tienen al menos una sesión no anulada, abierta o
  // cerrada (Parte 13, cierre: una tarea sin empezar no se puede completar). Las anuladas no cuentan.
  taskIdsWithSessions(ownerId: string, taskIds: readonly string[]): Promise<ReadonlySet<string>>;
  // Sesiones abiertas del propietario, de la más antigua a la más reciente.
  findOpenByOwner(ownerId: string): Promise<readonly WorkSession[]>;
  // Sesiones del propietario no anuladas que coinciden en algún instante con [from, to): empiezan antes de
  // `to` y terminan después de `from` (o siguen abiertas). Orden por inicio y, a igualdad, por id.
  findByOwnerBetween(ownerId: string, from: Date, to: Date): Promise<readonly WorkSession[]>;
  // Cierra una sesión solo si sigue abierta y sin anular (parar dos veces no cambia nada la segunda vez).
  // Devuelve si se aplicó.
  close(session: WorkSession): Promise<boolean>;
  // Guarda la corrección y, en la MISMA transacción, su auditoría. Bajo el mismo bloqueo por técnico que
  // `startWithinLimit`, rechaza (`limit`) si dejaría más de `max` sesiones simultáneas. Con `not_found` o
  // `limit` no se guarda ni se audita nada. Si falla la auditoría, no se aplica nada y el error se propaga.
  correctWithinLimit(session: WorkSession, event: ChangeEvent, max: number): Promise<CorrectResult>;
  // Anulación: guarda la sesión con `deletedAt` y su auditoría en UNA transacción. Devuelve false, sin
  // registrar nada, si la sesión ya no está activa o es de otro propietario.
  deleteAudited(session: WorkSession, event: ChangeEvent): Promise<boolean>;
  // Parte 12, B2 (cierre de mes): cierra en `endedAt` las sesiones no anuladas y abiertas que empezaron en
  // [from, before) y antes de `endedAt`, y devuelve sus ids. NO audita: el servicio de periodos lo hace en su
  // propia operación atómica. Un cierre de mes usa `PeriodRepository.closeMonthAudited`, no este método.
  closeOpenStartedBetween(
    from: Date,
    before: Date,
    endedAt: Date,
    updatedAt: Date,
  ): Promise<readonly string[]>;
}
