// Construcción de los valores anterior y nuevo de la auditoría de cambios (Parte 10, S4). Funciones puras.
// Aviso (CLAUDE.md [V5], D1): `title` y `description` pueden contener datos personales de terceros. Por eso
// solo se guardan los campos que cambian (nunca la tarea entera), jamás el propietario ni otros datos, y la
// entrada tiene un plazo de conservación que fijan las obligaciones del RGPD (S7).
import type { ChangeValues } from "./audit-changes.ts";
import { LINK_FIELDS, type Task } from "./task.ts";

const BASE_FIELDS = ["title", "description", "priority", "status", "dueDate"] as const;
// Parte 12 (S5): los vínculos con el catálogo se auditan como el resto. Ausente equivale a null.
const AUDITED_FIELDS = [...BASE_FIELDS, ...LINK_FIELDS] as const;

export interface RecordedChange {
  readonly before: ChangeValues;
  readonly after: ChangeValues | null;
}

const valueOf = (task: Task, field: (typeof AUDITED_FIELDS)[number]): string | null =>
  task[field] ?? null;

// Los vínculos solo se incluyen si la tarea los tiene: una tarea sin cliente se audita igual que antes.
function pick(task: Task): ChangeValues {
  const values: Record<string, string | null> = {};
  for (const field of BASE_FIELDS) values[field] = task[field];
  for (const field of LINK_FIELDS) {
    const value = task[field];
    if (value !== undefined) values[field] = value;
  }
  return values;
}

// Compara dos versiones de la misma tarea. Devuelve null si ningún campo auditable cambió.
export function taskChange(before: Task, after: Task): RecordedChange | null {
  const previous: Record<string, string | null> = {};
  const next: Record<string, string | null> = {};
  for (const field of AUDITED_FIELDS) {
    const previousValue = valueOf(before, field);
    const nextValue = valueOf(after, field);
    if (previousValue === nextValue) continue;
    previous[field] = previousValue;
    next[field] = nextValue;
  }
  return Object.keys(next).length === 0 ? null : { before: previous, after: next };
}

// Borrado lógico: valores auditables anteriores y ningún valor nuevo.
export function taskDeletion(task: Task): RecordedChange {
  return { before: pick(task), after: null };
}
