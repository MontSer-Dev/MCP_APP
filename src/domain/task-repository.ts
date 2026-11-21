// Puerto del repositorio de tareas: lo define el dominio y lo implementa la persistencia.
import { type Task } from "./task.ts";

export interface TaskRepository {
  insert(task: Task): Promise<void>;
  // Tareas no borradas del propietario: es lo que cuenta para el límite de 500.
  countActiveByOwner(ownerId: string): Promise<number>;
}
