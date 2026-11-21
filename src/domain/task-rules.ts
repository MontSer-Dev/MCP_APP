// Reglas de los campos de una tarea (modelo de datos de docs/arquitectura.md). Se comprueban aquí aunque
// los contratos Zod ya las validen en la entrada: defensa en profundidad.
import { DomainError } from "./errors.ts";
import { type NewTaskInput, PRIORITIES, type Priority } from "./task.ts";

export const MAX_TITLE_LENGTH = 120;
export const MAX_DESCRIPTION_LENGTH = 1000;
export const MAX_TASKS_PER_OWNER = 500;
// Mismo tope que el contrato de listar_tareas (src/mcp/contracts.ts, MAX_TAREAS_POR_RESPUESTA).
export const MAX_TASKS_PER_PAGE = 100;

const invalid = (message: string): DomainError => new DomainError("entrada_invalida", message);

// Devuelve el título sin espacios en los extremos, o lanza si queda vacío o es demasiado largo.
export function validTitle(title: string): string {
  const trimmed = title.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_TITLE_LENGTH) {
    throw invalid("El título debe tener entre 1 y 120 caracteres.");
  }
  return trimmed;
}

export function validPriority(priority: Priority | undefined): Priority {
  if (priority === undefined) return "media";
  if (!(PRIORITIES as readonly string[]).includes(priority)) {
    throw invalid("La prioridad debe ser baja, media o alta.");
  }
  return priority;
}

export function validDescription(description: string | undefined): string | null {
  if (description === undefined) return null;
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    throw invalid("La descripción admite como máximo 1000 caracteres.");
  }
  return description;
}

// Fecha de calendario real en formato AAAA-MM-DD: rechaza 2026-13-01 o 2026-02-30.
export function validDueDate(dueDate: string | undefined): string | null {
  if (dueDate === undefined) return null;
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? new Date(`${dueDate}T00:00:00Z`) : null;
  if (
    parsed === null ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== dueDate
  ) {
    throw invalid("La fecha límite debe tener el formato AAAA-MM-DD.");
  }
  return dueDate;
}

// Valida todos los campos que escribe la persona antes de construir nada.
export function validNewTask(input: NewTaskInput) {
  return {
    title: validTitle(input.title),
    description: validDescription(input.description),
    priority: validPriority(input.priority),
    dueDate: validDueDate(input.dueDate),
  };
}
