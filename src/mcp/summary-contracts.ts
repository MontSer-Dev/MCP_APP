// Contrato de resumen_tareas (cierre de la Parte 13; D2): recuento de tareas por estado y por cliente, SIN técnicos.
// La salida no lleva alias, tecnico_id, subject, títulos ni descripciones: solo números y nombres de cliente
// (texto no fiable, ya saneado). Entrada vacía: no hay nada que inyectar.
import { z } from "zod";
import type { TaskSummaryService } from "../domain/task-summary.ts";
import type { InternalLog } from "../observability/internal-log.ts";
import type { NameLookup } from "./hours-contracts.ts";
import type { CurrentActor } from "./tool-scopes.ts";

export interface TaskSummaryToolDeps {
  readonly summaryService: TaskSummaryService;
  readonly names: NameLookup;
  readonly currentActor: CurrentActor;
  readonly internalLog?: InternalLog;
}

const cuenta = z.number().int().min(0);

export const resumenTareasEntrada = z.strictObject({});

export const resumenTareasSalida = z.strictObject({
  pendientes: cuenta,
  completadas: cuenta,
  // Pendientes con fecha límite anterior a hoy (hora de Madrid).
  pendientes_vencidas: cuenta,
  // `cliente_id` null = tareas sin cliente. El nombre es texto no fiable (lo escribe la gente), ya saneado.
  por_cliente: z.array(
    z.strictObject({
      cliente_id: z.uuidv4().nullable(),
      cliente_nombre: z.string().max(120).nullable(),
      contenido_sospechoso: z.boolean(),
      pendientes: cuenta,
      completadas: cuenta,
    }),
  ),
});

export type ResumenTareasSalida = z.infer<typeof resumenTareasSalida>;
