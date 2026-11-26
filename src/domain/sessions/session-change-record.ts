// Antes y después de la auditoría de sesiones (Parte 12, T7; S6.8, S8). Funciones puras. Solo identificadores e
// instantes ISO: jamás el propietario ni nombres (D1, CLAUDE.md). Solo se guardan los instantes que cambian.
import type { ChangeValues } from "../audit-changes.ts";
import type { WorkSession } from "./session.ts";

export interface SessionRecordedChange {
  readonly before: ChangeValues;
  readonly after: ChangeValues | null;
}

const iso = (date: Date | null): string | null => (date === null ? null : date.toISOString());

// Compara dos versiones de la misma sesión. Devuelve null si ningún instante cambió.
export function sessionChange(
  before: WorkSession,
  after: WorkSession,
): SessionRecordedChange | null {
  const previous: Record<string, string | null> = {};
  const next: Record<string, string | null> = {};
  for (const field of ["startedAt", "endedAt"] as const) {
    if (iso(before[field]) === iso(after[field])) continue;
    previous[field] = iso(before[field]);
    next[field] = iso(after[field]);
  }
  return Object.keys(next).length === 0 ? null : { before: previous, after: next };
}

// Anulación (borrado lógico): valores anteriores y ningún valor nuevo.
export function sessionDeletion(session: WorkSession): SessionRecordedChange {
  return {
    before: {
      taskId: session.taskId,
      startedAt: iso(session.startedAt),
      endedAt: iso(session.endedAt),
    },
    after: null,
  };
}
