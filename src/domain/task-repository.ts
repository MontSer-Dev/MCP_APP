// Puerto del repositorio de tareas: lo define el dominio y lo implementa la persistencia.
import { type Task, type TaskFilters, type TaskPage } from "./task.ts";

export interface TaskRepository {
  insert(task: Task): Promise<void>;
  // Tareas no borradas del propietario: es lo que cuenta para el límite de 500.
  countActiveByOwner(ownerId: string): Promise<number>;
  // Filtra en el propio almacenamiento (POL-005): propietario, no borradas, filtros y tope.
  findActiveByOwner(ownerId: string, filters: TaskFilters, limit: number): Promise<TaskPage>;
}
