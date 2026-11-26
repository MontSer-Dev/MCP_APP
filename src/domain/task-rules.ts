// Reglas de los campos de una tarea (modelo de datos de docs/arquitectura.md). Se comprueban aquí aunque
// los contratos Zod ya las validen en la entrada: defensa en profundidad.
import { type Budget } from "./catalog/entities.ts";
import { DomainError } from "./errors.ts";
import {
  LINK_FIELDS,
  type LinkField,
  type NewTaskInput,
  PRIORITIES,
  type Priority,
  type Status,
  STATUSES,
  type TaskChanges,
  type TaskLinks,
} from "./task.ts";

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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LINK_LABEL: Record<LinkField, string> = {
  clientId: "El cliente",
  subclientId: "El subcliente",
  budgetId: "El presupuesto",
  projectId: "El proyecto",
  blockId: "El bloque",
};

// Parte 12 (S5): un identificador del catálogo es un UUID. Defensa en profundidad: el contrato Zod ya lo exige.
export function validLinkId(field: LinkField, value: unknown): string {
  if (typeof value !== "string" || !UUID.test(value)) {
    throw invalid(`${LINK_LABEL[field]} no es válido.`);
  }
  return value;
}

// Vínculos de una tarea nueva: solo los presentes, validados. Ausente (o undefined) significa «sin vínculo».
export function validNewLinks(input: TaskLinks): TaskLinks {
  const links: { -readonly [K in LinkField]?: string } = {};
  for (const field of LINK_FIELDS) {
    const value = input[field];
    if (value !== undefined) links[field] = validLinkId(field, value);
  }
  return links;
}

// Parte 12 (prueba 10): un presupuesto solo se usa con SU cliente. `budget` es lo que se encontró por su
// identificador (`null` si no existe): uno inexistente y uno de otro cliente se rechazan igual.
export function assertBudgetBelongsToClient(clientId: string, budget: Budget | null): void {
  if (budget?.clientId !== clientId) {
    throw invalid("El presupuesto no pertenece al cliente indicado.");
  }
}

// Un subcliente o un presupuesto no existen sin su cliente (la base también lo garantiza).
export function assertLinksHaveClient(links: TaskLinks): void {
  if (links.clientId !== undefined) return;
  if (links.subclientId !== undefined) throw invalid("El subcliente exige indicar el cliente.");
  if (links.budgetId !== undefined) throw invalid("El presupuesto exige indicar el cliente.");
}

// Valida todos los campos que escribe la persona antes de construir nada.
export function validNewTask(input: NewTaskInput) {
  return {
    title: validTitle(input.title),
    description: validDescription(input.description),
    priority: validPriority(input.priority),
    dueDate: validDueDate(input.dueDate),
    links: validNewLinks(input),
  };
}

// Valida los cambios de una edición con las mismas reglas que al crear. null vacía la descripción, la
// fecha límite o un vínculo del catálogo; tiene que llegar al menos un cambio. Los vínculos van aparte
// (`links`, con null donde se vacían): no son campos de la tarea hasta que el servicio los comprueba.
export function validChanges(changes: TaskChanges) {
  const fields: {
    title?: string;
    description?: string | null;
    priority?: Priority;
    dueDate?: string | null;
  } = {};
  if (changes.title !== undefined) fields.title = validTitle(changes.title);
  if (changes.description !== undefined) {
    fields.description =
      changes.description === null ? null : validDescription(changes.description);
  }
  if (changes.priority !== undefined) fields.priority = validPriority(changes.priority);
  if (changes.dueDate !== undefined) {
    fields.dueDate = changes.dueDate === null ? null : validDueDate(changes.dueDate);
  }
  const links: { -readonly [K in LinkField]?: string | null } = {};
  for (const field of LINK_FIELDS) {
    const value = changes[field];
    if (value !== undefined) links[field] = value === null ? null : validLinkId(field, value);
  }
  if (Object.keys(fields).length === 0 && Object.keys(links).length === 0) {
    throw invalid("Indica al menos un campo que cambiar.");
  }
  return { fields, links };
}

export function validStatus(status: Status): Status {
  if (!(STATUSES as readonly string[]).includes(status)) {
    throw invalid("El estado debe ser pendiente o completada.");
  }
  return status;
}
