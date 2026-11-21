// Entidad tarea del dominio (Parte 3), según el modelo de datos de docs/arquitectura.md. Los valores de
// prioridad y estado son los mismos que exponen los contratos (src/mcp/contracts.ts).
export const PRIORITIES = ["baja", "media", "alta"] as const;
export const STATUSES = ["pendiente", "completada"] as const;

export type Priority = (typeof PRIORITIES)[number];
export type Status = (typeof STATUSES)[number];

export interface Task {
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

export interface NewTaskInput {
  readonly title: string;
  readonly description?: string;
  readonly priority?: Priority;
  readonly dueDate?: string;
}

// Cambios de una edición: null vacía la descripción o la fecha; el título no se puede vaciar.
export interface TaskChanges {
  readonly title?: string;
  readonly description?: string | null;
  readonly priority?: Priority;
  readonly dueDate?: string | null;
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
