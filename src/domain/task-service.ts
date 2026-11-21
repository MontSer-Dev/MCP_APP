// Servicio de tareas del dominio (Parte 3). No importa nada de mcp-use, de PostgreSQL ni de Zod
// (docs/arquitectura.md, «Estructura de carpetas»).
import { randomUUID } from "node:crypto";
import { type NewTaskInput, type Task } from "./task.ts";
import { type TaskRepository } from "./task-repository.ts";
import { validTitle } from "./task-rules.ts";

export interface TaskServiceDeps {
  readonly repository: TaskRepository;
  // Reloj y generador de identificadores inyectables, para pruebas deterministas.
  readonly now?: () => Date;
  readonly newId?: () => string;
}

export function createTaskService(deps: TaskServiceDeps) {
  const now = deps.now ?? (() => new Date());
  const newId = deps.newId ?? randomUUID;

  return {
    // El id, el estado, las fechas y el propietario los pone el sistema: la tarea se construye solo con
    // los campos permitidos de la entrada, y cualquier otro campo que llegue se ignora (S3).
    async createTask(ownerId: string, input: NewTaskInput): Promise<Task> {
      const title = validTitle(input.title);
      const createdAt = now();
      const task: Task = {
        id: newId(),
        ownerId,
        title,
        description: input.description ?? null,
        priority: input.priority ?? "media",
        status: "pendiente",
        dueDate: input.dueDate ?? null,
        createdAt,
        updatedAt: createdAt,
        deletedAt: null,
      };
      await deps.repository.insert(task);
      return task;
    },
  };
}
