// Proyección de resumen_tareas (cierre de la Parte 13; D2): de los recuentos del servicio a la salida que reciben
// el modelo y el widget. Solo números y nombres de cliente SANEADOS (texto no fiable): nunca técnicos ni títulos.
import type { TaskSummary } from "../../domain/task-summary.ts";
import type { ResumenTareasSalida } from "../summary-contracts.ts";
import { asData, looksLikeInstruction, sanitizeUntrusted } from "../untrusted-text.ts";
import { AVISO_DE_DATOS_HORAS, MARCA_SOSPECHOSO } from "./hours-projection.ts";

export function toSummaryOutput(
  summary: TaskSummary,
  clientNames: ReadonlyMap<string, string>,
): ResumenTareasSalida {
  return {
    pendientes: summary.pending,
    completadas: summary.completed,
    pendientes_vencidas: summary.overdue,
    por_cliente: summary.byClient.map((row) => {
      const raw = row.clientId === null ? undefined : clientNames.get(row.clientId);
      const name = raw === undefined ? null : sanitizeUntrusted(raw);
      return {
        cliente_id: row.clientId,
        cliente_nombre: name,
        contenido_sospechoso: name !== null && looksLikeInstruction(name),
        pendientes: row.pending,
        completadas: row.completed,
      };
    }),
  };
}

const count = (n: number, one: string, many: string): string =>
  `${String(n)} ${n === 1 ? one : many}`;

export function describeSummary(salida: ResumenTareasSalida): string {
  const hayNombres = salida.por_cliente.some((c) => c.cliente_nombre !== null);
  return [
    "Resumen de tareas (solo lectura, sin técnicos).",
    `Total: ${count(salida.pendientes, "pendiente", "pendientes")}, ${count(salida.completadas, "completada", "completadas")}, ${count(salida.pendientes_vencidas, "vencida", "vencidas")}.`,
    ...(hayNombres ? [AVISO_DE_DATOS_HORAS] : []),
    ...salida.por_cliente.map((c) => {
      const quien =
        c.cliente_id === null
          ? "sin cliente"
          : c.cliente_nombre === null
            ? `cliente ${c.cliente_id}`
            : `cliente ${asData(c.cliente_nombre)} (id ${c.cliente_id})`;
      return (
        `- ${quien}: ${count(c.pendientes, "pendiente", "pendientes")}, ${count(c.completadas, "completada", "completadas")}` +
        (c.contenido_sospechoso ? ` ${MARCA_SOSPECHOSO}` : "")
      );
    }),
  ].join("\n");
}
