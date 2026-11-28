// Repositorio de tareas en memoria, para pruebas rápidas (Parte 3). Implementa el mismo puerto que el
// repositorio PostgreSQL (C7) y debe pasar la misma batería de pruebas.
import { type AuditChangeLog, type ChangeEvent } from "../domain/audit-changes.ts";
import { type Task, type TaskFilters, type TaskPage } from "../domain/task.ts";
import {
  assertPageLimit,
  type TaskRepository,
  type TaskSummaryRow,
} from "../domain/task-repository.ts";
import { type VisibleSet } from "../domain/team.ts";
import { InMemoryAuditChanges } from "./in-memory-audit-changes.ts";

// Ventanas [from, to) sobre la fecha de creación, igual que en la consulta de PostgreSQL.
function isVisible(task: Task, visible: VisibleSet): boolean {
  if (visible.kind === "all") return true;
  const created = task.createdAt.getTime();
  return visible.windows.some(
    (w) =>
      w.ownerId === task.ownerId &&
      (w.from === null || created >= w.from.getTime()) &&
      (w.to === null || created < w.to.getTime()),
  );
}

export class InMemoryTaskRepository implements TaskRepository {
  readonly #tasks = new Map<string, Task>();
  readonly #audit: AuditChangeLog;

  // `audit` es donde `updateAudited` deja su registro (S9). Sin él, uno propio que nadie más lee: para que el
  // servidor lo vea, se pasa el mismo registro que usa el resto (create-persistence.ts).
  constructor(audit: AuditChangeLog = new InMemoryAuditChanges()) {
    this.#audit = audit;
  }

  insert(task: Task): Promise<void> {
    this.#tasks.set(task.id, task);
    return Promise.resolve();
  }

  // En memoria contar e insertar ya es atómico: JavaScript ejecuta este método sin interrupciones.
  insertWithinLimit(task: Task, max: number): Promise<boolean> {
    let active = 0;
    for (const stored of this.#tasks.values()) {
      if (stored.ownerId === task.ownerId && stored.deletedAt === null) active++;
    }
    if (active >= max) return Promise.resolve(false);
    this.#tasks.set(task.id, task);
    return Promise.resolve(true);
  }

  update(task: Task): Promise<boolean> {
    const stored = this.#tasks.get(task.id);
    if (stored?.ownerId !== task.ownerId || stored.deletedAt !== null)
      return Promise.resolve(false);
    this.#tasks.set(task.id, task);
    return Promise.resolve(true);
  }

  // S9: cambio y auditoría juntos. Si el registro falla, se deshace el cambio y el error se propaga (la
  // «transacción» en memoria). Solo se deshace si la tarea sigue siendo la que este método guardó.
  async updateAudited(task: Task, event: ChangeEvent): Promise<boolean> {
    const stored = this.#tasks.get(task.id);
    if (stored?.ownerId !== task.ownerId || stored.deletedAt !== null) return false;
    this.#tasks.set(task.id, task);
    try {
      await this.#audit.record(event);
    } catch (error) {
      if (this.#tasks.get(task.id) === task) this.#tasks.set(task.id, stored);
      throw error;
    }
    return true;
  }

  findActiveById(id: string, ownerId: string): Promise<Task | null> {
    const task = this.#tasks.get(id);
    return Promise.resolve(task?.ownerId === ownerId && task.deletedAt === null ? task : null);
  }

  countActiveByOwner(ownerId: string): Promise<number> {
    let count = 0;
    for (const task of this.#tasks.values()) {
      if (task.ownerId === ownerId && task.deletedAt === null) count++;
    }
    return Promise.resolve(count);
  }

  findActiveByOwner(ownerId: string, filters: TaskFilters, limit: number): Promise<TaskPage> {
    // El error llega como promesa rechazada, igual que en PostgreSQL (este método no es async).
    try {
      assertPageLimit(limit);
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
    // Mismo orden que PostgreSQL: por fecha de creación y, a igualdad, por id.
    const matching = [...this.#tasks.values()]
      .filter(
        (task) =>
          task.ownerId === ownerId &&
          task.deletedAt === null &&
          (filters.status === undefined || task.status === filters.status) &&
          (filters.priority === undefined || task.priority === filters.priority),
      )
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
    return Promise.resolve({ tasks: matching.slice(0, limit), total: matching.length });
  }

  summarizeActive(hoy: string): Promise<readonly TaskSummaryRow[]> {
    const porCliente = new Map<
      string | null,
      { pending: number; completed: number; overdue: number }
    >();
    for (const task of this.#tasks.values()) {
      if (task.deletedAt !== null) continue;
      const clave = task.clientId ?? null;
      const fila = porCliente.get(clave) ?? { pending: 0, completed: 0, overdue: 0 };
      if (task.status === "completada") {
        fila.completed += 1;
      } else {
        fila.pending += 1;
        if (task.dueDate !== null && task.dueDate < hoy) fila.overdue += 1;
      }
      porCliente.set(clave, fila);
    }
    return Promise.resolve(
      [...porCliente.entries()].map(([clientId, fila]) => ({ clientId, ...fila })),
    );
  }

  findActiveVisibleById(id: string, visible: VisibleSet): Promise<Task | null> {
    const task = this.#tasks.get(id);
    return Promise.resolve(
      task !== undefined && task.deletedAt === null && isVisible(task, visible) ? task : null,
    );
  }

  findActiveVisible(visible: VisibleSet, filters: TaskFilters, limit: number): Promise<TaskPage> {
    try {
      assertPageLimit(limit);
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
    const matching = [...this.#tasks.values()]
      .filter(
        (task) =>
          task.deletedAt === null &&
          isVisible(task, visible) &&
          (filters.status === undefined || task.status === filters.status) &&
          (filters.priority === undefined || task.priority === filters.priority),
      )
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
    return Promise.resolve({ tasks: matching.slice(0, limit), total: matching.length });
  }

  findByIds(ids: readonly string[]): Promise<readonly Task[]> {
    const wanted = new Set(ids);
    return Promise.resolve([...this.#tasks.values()].filter((task) => wanted.has(task.id)));
  }

  // Solo para pruebas: copia de todo lo guardado.
  snapshot(): Task[] {
    return [...this.#tasks.values()];
  }
}
