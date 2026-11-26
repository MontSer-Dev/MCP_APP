// Traducción del dominio al contrato público (docs/arquitectura.md: src/mcp «da forma a la respuesta»).
// La proyección elige los campos uno a uno y nunca incluye el propietario ni el borrado lógico; después,
// el contrato Zod la valida campo a campo (Refuerzo V4 de la Parte 4).
import type { z } from "zod";
import type { Task, TaskPage } from "../domain/task.ts";
import { listarTareasSalida, type tareaPublica } from "./contracts.ts";

type TareaPublica = z.infer<typeof tareaPublica>;
type ListarTareasSalida = z.infer<typeof listarTareasSalida>;

export function toPublicTask(task: Task): TareaPublica {
  return {
    id: task.id,
    titulo: task.title,
    descripcion: task.description,
    prioridad: task.priority,
    estado: task.status,
    fecha_limite: task.dueDate,
    creada_en: task.createdAt.toISOString(),
    actualizada_en: task.updatedAt.toISOString(),
    // Parte 12: solo los vínculos que la tarea tiene; los ausentes se omiten.
    ...(task.clientId === undefined ? {} : { cliente_id: task.clientId }),
    ...(task.subclientId === undefined ? {} : { subcliente_id: task.subclientId }),
    ...(task.budgetId === undefined ? {} : { presupuesto_id: task.budgetId }),
    ...(task.projectId === undefined ? {} : { proyecto_id: task.projectId }),
    ...(task.blockId === undefined ? {} : { bloque_id: task.blockId }),
  };
}

export function toListOutput(page: TaskPage): ListarTareasSalida {
  return listarTareasSalida.parse({ tareas: page.tasks.map(toPublicTask), total: page.total });
}
