// Servicio de tareas del dominio (Parte 3). No importa nada de mcp-use, de PostgreSQL ni de Zod
// (docs/arquitectura.md, «Estructura de carpetas»).
//
// Cada operación pregunta primero a la política de autorización (TaskAuthorizer) y solo después toca el
// repositorio, siempre dentro del ámbito que la política devuelve (V3: «aplicar la política antes de
// consultar o cambiar registros»; POL-001 y POL-005). Una tarea ajena y una que no existe responden igual,
// «no encontrada», para no revelar qué identificadores existen (prueba 6 del plan).
import { randomUUID } from "node:crypto";
import { type TaskAction, type TaskAuthorizer } from "./authorization.ts";
import { DomainError } from "./errors.ts";
import {
  type NewTaskInput,
  type Status,
  type Task,
  type TaskChanges,
  type TaskFilters,
  type TaskPage,
} from "./task.ts";
import { type TaskRepository } from "./task-repository.ts";
import {
  MAX_TASKS_PER_OWNER,
  MAX_TASKS_PER_PAGE,
  validChanges,
  validNewTask,
  validStatus,
} from "./task-rules.ts";

export interface TaskServiceDeps {
  readonly authorizer: TaskAuthorizer;
  readonly repository: TaskRepository;
  // Reloj y generador de identificadores inyectables, para pruebas deterministas.
  readonly now?: () => Date;
  readonly newId?: () => string;
}

const notFound = (): DomainError => new DomainError("no_encontrada", "La tarea no existe.");

export function createTaskService(deps: TaskServiceDeps) {
  const now = deps.now ?? (() => new Date());
  const newId = deps.newId ?? randomUUID;

  // Devuelve el propietario sobre el que puede actuar el sujeto, o lanza si la política lo deniega.
  function scope(subject: string, action: TaskAction): string {
    const decision = deps.authorizer.authorize(subject, action);
    if (!decision.allowed) {
      throw new DomainError("no_autorizado", "No tienes permiso para esta operación.");
    }
    return decision.ownerId;
  }

  // Busca la tarea dentro del ámbito; si no está (ajena, borrada o inexistente), «no encontrada».
  async function findOwned(subject: string, action: TaskAction, id: string): Promise<Task> {
    const task = await deps.repository.findActiveById(id, scope(subject, action));
    if (task === null) throw notFound();
    return task;
  }

  // Si la tarea dejó de estar activa entre la búsqueda y el guardado, la escritura no se aplica.
  async function save(task: Task): Promise<Task> {
    if (!(await deps.repository.update(task))) throw notFound();
    return task;
  }

  return {
    // El id, el estado, las fechas y el propietario los pone el sistema: la tarea se construye solo con
    // los campos permitidos de la entrada, y cualquier otro campo que llegue se ignora (S3).
    async createTask(subject: string, input: NewTaskInput): Promise<Task> {
      const ownerId = scope(subject, "crear");
      const fields = validNewTask(input);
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
      // Límite de tareas por propietario (AM-08, AM-14): contar e insertar es una sola operación atómica
      // del repositorio, así que dos altas simultáneas no pueden superarlo (C12).
      if (!(await deps.repository.insertWithinLimit(task, MAX_TASKS_PER_OWNER))) {
        throw new DomainError("limite_alcanzado", "Has llegado al máximo de 500 tareas.");
      }
      return task;
    },

    // Solo las tareas del propietario, no borradas, con los filtros; como mucho 100 y el total (AM-22).
    // async: si la política deniega, el error llega como promesa rechazada, igual que en las demás.
    async listTasks(subject: string, filters: TaskFilters): Promise<TaskPage> {
      return deps.repository.findActiveByOwner(
        scope(subject, "listar"),
        filters,
        MAX_TASKS_PER_PAGE,
      );
    },

    async getTask(subject: string, id: string): Promise<Task> {
      return findOwned(subject, "leer", id);
    },

    async setStatus(subject: string, id: string, status: Status): Promise<Task> {
      const task = await findOwned(subject, "completar", id);
      return save({ ...task, status: validStatus(status), updatedAt: now() });
    },

    async editTask(subject: string, id: string, changes: TaskChanges): Promise<Task> {
      const task = await findOwned(subject, "editar", id);
      return save({ ...task, ...validChanges(changes), updatedAt: now() });
    },

    // Comprobación previa al borrado (Parte 5, C6): la capa MCP la usa antes de emitir el permiso de un solo
    // uso, para no emitirlo si la política no deja borrar. No cambia la tarea.
    async checkDelete(subject: string, id: string): Promise<Task> {
      return findOwned(subject, "borrar", id);
    },

    // Borrado lógico y auditado (AM-11, D8): la tarea deja de verse pero se conserva con su fecha de
    // borrado. El permiso temporal de un solo uso se exige en la capa MCP (Parte 5).
    async deleteTask(subject: string, id: string): Promise<void> {
      const task = await findOwned(subject, "borrar", id);
      const deletedAt = now();
      await save({ ...task, deletedAt, updatedAt: deletedAt });
    },
  };
}

export type TaskService = ReturnType<typeof createTaskService>;
