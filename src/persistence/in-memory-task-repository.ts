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

  // Solo para pruebas: copia de todo lo guardado.
  snapshot(): Task[] {
    return [...this.#tasks.values()];
  }
}
