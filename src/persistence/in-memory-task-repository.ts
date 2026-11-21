// Repositorio de tareas en memoria, para pruebas rápidas (Parte 3). Implementa el mismo puerto que el
// repositorio PostgreSQL (C7) y debe pasar la misma batería de pruebas.
import { type Task } from "../domain/task.ts";
import { type TaskRepository } from "../domain/task-repository.ts";

export class InMemoryTaskRepository implements TaskRepository {
  readonly #tasks = new Map<string, Task>();

  insert(task: Task): Promise<void> {
    this.#tasks.set(task.id, task);
    return Promise.resolve();
  }

  countActiveByOwner(ownerId: string): Promise<number> {
    let count = 0;
    for (const task of this.#tasks.values()) {
      if (task.ownerId === ownerId && task.deletedAt === null) count++;
    }
    return Promise.resolve(count);
  }

  // Solo para pruebas: copia de todo lo guardado.
  snapshot(): Task[] {
    return [...this.#tasks.values()];
  }
}
