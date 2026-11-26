// Entidad tarea del dominio (Parte 3), según el modelo de datos de docs/arquitectura.md. Los valores de
// prioridad y estado son los mismos que exponen los contratos (src/mcp/contracts.ts).
export const PRIORITIES = ["baja", "media", "alta"] as const;
export const STATUSES = ["pendiente", "completada"] as const;

export type Priority = (typeof PRIORITIES)[number];
export type Status = (typeof STATUSES)[number];

// Parte 12 (S5): vínculos opcionales de la tarea con el catálogo. Ausente significa «sin vínculo» (las tareas
// anteriores a la Parte 12 no tienen ninguno): el repositorio no devuelve el campo cuando la columna es NULL.
export interface TaskLinks {
  readonly clientId?: string;
  readonly subclientId?: string;
  readonly budgetId?: string;
  readonly projectId?: string;
  readonly blockId?: string;
}

export const LINK_FIELDS = ["clientId", "subclientId", "budgetId", "projectId", "blockId"] as const;
export type LinkField = (typeof LINK_FIELDS)[number];

export interface Task extends TaskLinks {
  readonly id: string;
  readonly ownerId: string;
  readonly title: string;
  readonly description: string | null;
  readonly priority: Priority;
  readonly status: Status;
  readonly dueDate: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly deletedAt: Date | null;
}

export interface NewTaskInput extends TaskLinks {
  readonly title: string;
  readonly description?: string;
  readonly priority?: Priority;
  readonly dueDate?: string;
}

// Cambios de una edición: null vacía la descripción o la fecha; el título no se puede vaciar.
// Los vínculos del catálogo también se pueden vaciar con null (Parte 12).
export interface TaskChanges {
  readonly title?: string;
  readonly description?: string | null;
  readonly priority?: Priority;
  readonly dueDate?: string | null;
  readonly clientId?: string | null;
  readonly subclientId?: string | null;
  readonly budgetId?: string | null;
  readonly projectId?: string | null;
  readonly blockId?: string | null;
}

export interface TaskFilters {
  readonly status?: Status;
  readonly priority?: Priority;
}

export interface TaskPage {
  readonly tasks: readonly Task[];
  // Total de tareas que cumplen el filtro, aunque la página traiga menos.
  readonly total: number;
}
