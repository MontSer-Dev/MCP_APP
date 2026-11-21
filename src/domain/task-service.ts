// Servicio de tareas del dominio (Parte 3). No importa nada de mcp-use, de PostgreSQL ni de Zod
// (docs/arquitectura.md, «Estructura de carpetas»).
import { randomUUID } from "node:crypto";
import { DomainError } from "./errors.ts";
import { type NewTaskInput, type Task, type TaskFilters, type TaskPage } from "./task.ts";
import { type TaskRepository } from "./task-repository.ts";
import { MAX_TASKS_PER_OWNER, MAX_TASKS_PER_PAGE, validNewTask } from "./task-rules.ts";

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
      const fields = validNewTask(input);
      // Límite de tareas por propietario (AM-08, AM-14). En PostgreSQL, la cuenta y el alta van en la
      // misma transacción para que dos altas simultáneas no lo superen (C12).
      if ((await deps.repository.countActiveByOwner(ownerId)) >= MAX_TASKS_PER_OWNER) {
        throw new DomainError("limite_alcanzado", "Has llegado al máximo de 500 tareas.");
      }
      const createdAt = now();
      const task: Task = {
        ...fields,
        id: newId(),
        ownerId,
        status: "pendiente",
        createdAt,
        updatedAt: createdAt,
        deletedAt: null,
      };
      await deps.repository.insert(task);
      return task;
    },

    // Solo las tareas del propietario, no borradas, con los filtros; como mucho 100 y el total (AM-22).
    listTasks(ownerId: string, filters: TaskFilters): Promise<TaskPage> {
      return deps.repository.findActiveByOwner(ownerId, filters, MAX_TASKS_PER_PAGE);
    },
  };
}
