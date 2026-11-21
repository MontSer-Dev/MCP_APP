// Puerto del repositorio de tareas: lo define el dominio y lo implementa la persistencia. Todas las
// búsquedas reciben el propietario y filtran en el propio almacenamiento (POL-005): nunca se carga una
// tarea ajena para descartarla después.
import { type Task, type TaskFilters, type TaskPage } from "./task.ts";

export interface TaskRepository {
  insert(task: Task): Promise<void>;
  // Guarda los cambios de una tarea existente del mismo propietario (task.ownerId).
  update(task: Task): Promise<void>;
  // La tarea con ese id si es del propietario y no está borrada; si no, null.
  findActiveById(id: string, ownerId: string): Promise<Task | null>;
  // Tareas no borradas del propietario: es lo que cuenta para el límite de 500.
  countActiveByOwner(ownerId: string): Promise<number>;
  // Propietario, no borradas, filtros y tope.
  findActiveByOwner(ownerId: string, filters: TaskFilters, limit: number): Promise<TaskPage>;
}
