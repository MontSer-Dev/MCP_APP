// Puerto del repositorio de tareas: lo define el dominio y lo implementa la persistencia.
import { type Task } from "./task.ts";

export interface TaskRepository {
  insert(task: Task): Promise<void>;
}
