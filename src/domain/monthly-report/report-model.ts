// Modelo del informe mensual (Parte 13; S2, S4, S6.1, S6.2, S6.9). Es el resultado del dominio: lo consumen el
// escritor de Excel (hojas Registro y Resumen) y la herramienta que le da al modelo SOLO los totales. No lleva
// nombres completos, subject, tecnico_id ni identificadores internos de ningún tipo (D1, D3): solo el alias, el
// nombre visible y los nombres legibles del catálogo. No lleva fecha de generación: el mismo mes cerrado da
// siempre el mismo modelo.
//
// Lo que se muestra de cada sesión:
// - `date`: día de Madrid en que EMPEZÓ. Una sesión pertenece al mes en que empezó (L5 de la Parte 12) y se
//   cuenta ENTERA en ese mes, aunque termine en el siguiente.
// - `startTime` y `endTime`: «HH:mm» en hora de Madrid. Si la sesión sigue abierta, `endTime` es null y `open`
//   es true (su duración se mide hasta el reloj del servidor). Si pasa de medianoche, `crossesMidnight` es true
//   y `endDay` es el día (de Madrid) en que terminó, para que el Excel pueda mostrarlo.
// - `realHours`: duración real; `imputedHours`: lo que le toca tras repartir el tiempo entre las sesiones
//   simultáneas del mismo técnico (suma exacta de las filas = total, método del resto mayor).

export const NO_BUDGET_LABEL = "Sin presupuesto";
export const UNKNOWN_LABEL = "(desconocido)";
export const NO_CLIENT_LABEL = "Sin cliente";
export const NO_SUBCLIENT_LABEL = "Sin subcliente";
export const NO_PROJECT_LABEL = "Sin proyecto";
export const NO_BLOCK_LABEL = "Sin bloque";

// Tope de filas del Registro de un informe (protege la memoria del servidor al generar el archivo).
export const MAX_RECORD_ROWS = 50_000;

// Ámbito realmente aplicado: «propio», «equipo», «global» (todos los técnicos, con detalle) o «resumen»
// (Dirección sin motivo: sin Registro y sin técnicos).
export type ReportScope = "propio" | "equipo" | "global" | "resumen";

export interface ReportRecordRow {
  readonly date: string; // AAAA-MM-DD, Madrid
  readonly alias: string;
  // Nombre visible (D3) o null si el técnico no tiene.
  readonly displayName: string | null;
  // Lo que se enseña en la columna «técnico»: «Nombre visible (TEC-0001)» o solo el alias.
  readonly technician: string;
  // Vacío si la tarea no tiene ese vínculo; el presupuesto ausente es «Sin presupuesto».
  readonly client: string;
  readonly subclient: string;
  readonly project: string;
  readonly budget: string;
  readonly block: string;
  readonly startTime: string; // HH:mm, Madrid
  readonly endTime: string | null; // HH:mm, Madrid; null si sigue abierta
  readonly endDay: string | null; // AAAA-MM-DD, Madrid; null si sigue abierta
  readonly crossesMidnight: boolean;
  readonly open: boolean;
  readonly realHours: number;
  readonly imputedHours: number;
}

export interface ReportSummaryRow {
  readonly name: string;
  readonly monthHours: number;
  // Año natural hasta el final del mes pedido.
  readonly yearHours: number;
}

export interface ReportSummary {
  readonly byClient: readonly ReportSummaryRow[];
  readonly byBlock: readonly ReportSummaryRow[];
  readonly bySubclient: readonly ReportSummaryRow[];
  readonly byProject: readonly ReportSummaryRow[];
  // «Sin presupuesto» agrupa las horas de tareas sin presupuesto.
  readonly byBudget: readonly ReportSummaryRow[];
  readonly totalMonthHours: number;
  readonly totalYearHours: number;
}

// Lo único que ve el modelo de IA (junto con el alcance): sin filas ni nombres.
export interface ReportTotals {
  readonly totalImputedHours: number;
  readonly totalRealHours: number;
  readonly sessionCount: number;
  readonly withoutBudgetHours: number;
}

export interface ReportFilters {
  readonly technicianAlias: string | null;
  // Nombre legible del cliente o bloque filtrado, nunca su id.
  readonly client: string | null;
  readonly block: string | null;
}

export interface ReportModel {
  readonly month: string; // AAAA-MM
  readonly year: number;
  readonly scope: ReportScope;
  // false: solo resumen (Registro vacío y sin técnicos).
  readonly detail: boolean;
  readonly filters: ReportFilters;
  readonly record: readonly ReportRecordRow[];
  readonly summary: ReportSummary;
  readonly totals: ReportTotals;
}

export interface ReportRequest {
  readonly month: string; // AAAA-MM
  // Responsable: «propio» o «equipo». Sin indicar, el más estrecho.
  readonly scope?: "propio" | "equipo";
  // Filtros opcionales (Administración y Dirección con motivo): alias del técnico, nunca su identificador.
  readonly technicianAlias?: string;
  readonly clientId?: string;
  readonly blockId?: string;
  // Motivo de Dirección para el detalle (D2), auditado.
  readonly reason?: string;
}
