// Construcción de los valores anterior y nuevo de la auditoría de cambios (Parte 10, S4). Funciones puras.
// Aviso (CLAUDE.md [V5], D1): `title` y `description` pueden contener datos personales de terceros. Por eso
// solo se guardan los campos que cambian (nunca la tarea entera), jamás el propietario ni otros datos, y la
// entrada tiene un plazo de conservación que fijan las obligaciones del RGPD (S7).
import type { ChangeValues } from "./audit-changes.ts";
import type { Task } from "./task.ts";

const AUDITED_FIELDS = ["title", "description", "priority", "status", "dueDate"] as const;

export interface RecordedChange {
  readonly before: ChangeValues;
  readonly after: ChangeValues | null;
}

function pick(task: Task): ChangeValues {
  const values: Record<string, string | null> = {};
  for (const field of AUDITED_FIELDS) values[field] = task[field];
  return values;
}

// Compara dos versiones de la misma tarea. Devuelve null si ningún campo auditable cambió.
export function taskChange(before: Task, after: Task): RecordedChange | null {
  const previous: Record<string, string | null> = {};
  const next: Record<string, string | null> = {};
  for (const field of AUDITED_FIELDS) {
    if (before[field] === after[field]) continue;
    previous[field] = before[field];
    next[field] = after[field];
  }
  return Object.keys(next).length === 0 ? null : { before: previous, after: next };
}

// Borrado lógico: valores auditables anteriores y ningún valor nuevo.
export function taskDeletion(task: Task): RecordedChange {
  return { before: pick(task), after: null };
}
