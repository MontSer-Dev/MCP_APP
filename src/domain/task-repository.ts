// Puerto del repositorio de tareas: lo define el dominio y lo implementa la persistencia. Todas las
// búsquedas reciben el propietario y filtran en el propio almacenamiento (POL-005): nunca se carga una
// tarea ajena para descartarla después.
import { type ChangeEvent } from "./audit-changes.ts";
import { type Task, type TaskFilters, type TaskPage } from "./task.ts";
import { type VisibleSet } from "./team.ts";

export interface TaskRepository {
  insert(task: Task): Promise<void>;
  // Inserta solo si el propietario tiene menos de `max` tareas activas, de forma atómica: dos altas
  // simultáneas no pueden superar el límite (C12). Devuelve si insertó.
  insertWithinLimit(task: Task, max: number): Promise<boolean>;
  // Guarda los cambios solo si la tarea sigue activa (no borrada) y es del mismo propietario
  // (task.ownerId). Devuelve si se aplicó: así una escritura nunca resucita una tarea borrada a la vez
  // (R1-001 de la revisión de la PR A).
  update(task: Task): Promise<boolean>;
  // S9 (L18): lo mismo que `update` y, en la MISMA transacción, el registro de auditoría del cambio: si falla
  // cualquiera de los dos, no se aplica ninguno y el error se propaga. Devuelve false, sin registrar nada, si
  // el cambio no afecta a ninguna tarea (ya borrada o de otro propietario). El borrado lógico es un cambio
  // con `deletedAt`, así que también es atómico.
  updateAudited(task: Task, event: ChangeEvent): Promise<boolean>;
  // La tarea con ese id si es del propietario y no está borrada; si no, null.
  findActiveById(id: string, ownerId: string): Promise<Task | null>;
  // Tareas no borradas del propietario: es lo que cuenta para el límite de 500.
  countActiveByOwner(ownerId: string): Promise<number>;
  // Propietario, no borradas, filtros y tope.
  findActiveByOwner(ownerId: string, filters: TaskFilters, limit: number): Promise<TaskPage>;
  // Parte 10 (S5): consultas por conjunto visible. El filtro por propietario y fechas (sobre createdAt,
  // intervalo [from, to)) va dentro de la consulta. Una tarea fuera del conjunto visible devuelve null o no
  // aparece, igual que una inexistente. Las borradas nunca se devuelven.
  findActiveVisibleById(id: string, visible: VisibleSet): Promise<Task | null>;
  findActiveVisible(visible: VisibleSet, filters: TaskFilters, limit: number): Promise<TaskPage>;
  // Parte 12 (horas): las tareas con esos ids, de cualquier propietario y también las borradas (las horas de una
  // tarea borrada siguen contando). NO filtra por propietario: solo se llama con ids que ya salieron de sesiones
  // dentro del ámbito autorizado del solicitante, nunca con ids recibidos de fuera. Los inexistentes se omiten.
  findByIds(ids: readonly string[]): Promise<readonly Task[]>;
  // Cierre de la Parte 13: recuento de las tareas activas de TODOS los propietarios, por cliente (null = sin
  // cliente). Solo devuelve números: ni propietarios ni títulos. NO filtra por propietario, así que solo lo llama
  // el servicio de resumen tras una decisión de autorización con ámbito «resumen». `hoy` es AAAA-MM-DD (Madrid).
  summarizeActive(hoy: string): Promise<readonly TaskSummaryRow[]>;
}

// Una fila del resumen: tareas pendientes, completadas y pendientes vencidas (fecha límite anterior a hoy).
export interface TaskSummaryRow {
  readonly clientId: string | null;
  readonly pending: number;
  readonly completed: number;
  readonly overdue: number;
}

// Aviso R3-001 de la revisión de la PR B: con un tope menor que 1 la página vendría vacía y el total no
// sería fiable. Lo comprueban las dos implementaciones del puerto.
export function assertPageLimit(limit: number): void {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error("El tope de página debe ser un entero mayor que 0.");
  }
}
