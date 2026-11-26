// Tipos de entrada y salida del servicio de horas (Parte 12). La salida contiene SOLO los campos autorizados
// (D1): horas, vínculos del catálogo y alias del técnico. Nunca nombres, tecnico_id ni subject, y nunca el
// título ni la descripción de una tarea (son datos no fiables que no hace falta devolver al modelo).
import type { Role, Scope } from "../authorization.ts";
import type { Task } from "../task.ts";

// Quien consulta: identificador interno y rol, tomados del contexto autenticado del servidor.
export interface HoursActor {
  readonly id: string;
  readonly role: Role | null;
}

// Días de calendario de Europe/Madrid, «AAAA-MM-DD», ambos incluidos.
export interface HoursFilters {
  readonly from: string;
  readonly to: string;
  readonly clientId?: string;
  readonly projectId?: string;
  readonly budgetId?: string;
}

export interface DaySessionRow {
  readonly sessionId: string;
  readonly taskId: string;
  readonly startedAt: string; // ISO UTC
  readonly endedAt: string | null; // ISO UTC; null si sigue en marcha
  readonly startedLocal: string; // «AAAA-MM-DD HH:mm» en Madrid, solo para mostrar
  readonly imputedHours: number;
}

export interface RunningSessionRow {
  readonly sessionId: string;
  readonly taskId: string;
  readonly startedAt: string; // ISO UTC
}

// «Mi trabajo»: las sesiones del técnico en un día, sus cronómetros en marcha y el total imputado del día.
export interface MyDay {
  readonly day: string;
  readonly sessions: readonly DaySessionRow[];
  readonly running: readonly RunningSessionRow[];
  // Es exactamente la suma de `imputedHours` de las filas (método del resto mayor).
  readonly totalImputedHours: number;
}

export interface HoursRow {
  readonly alias: string;
  readonly taskId: string;
  readonly clientId: string | null;
  readonly subclientId: string | null;
  readonly projectId: string | null;
  readonly blockId: string | null;
  readonly budgetId: string | null;
  readonly imputedHours: number;
  readonly realHours: number;
}

export interface HoursDetail {
  readonly kind: "detail";
  readonly rows: readonly HoursRow[];
  readonly totalImputedHours: number;
  readonly totalRealHours: number;
}

// Resumen sin técnicos: lo que recibe Dirección salvo que declare un motivo (D2).
export interface HoursSummary {
  readonly kind: "summary";
  readonly byClient: readonly { readonly clientId: string | null; readonly imputedHours: number }[];
  readonly withoutBudgetHours: number;
  readonly totalImputedHours: number;
}

export type HoursResult = HoursDetail | HoursSummary;

export interface TeamWeek {
  readonly from: string;
  readonly to: string;
  readonly totalImputedHours: number;
  readonly byAlias: readonly { readonly alias: string; readonly imputedHours: number }[];
  readonly byClient: readonly { readonly clientId: string | null; readonly imputedHours: number }[];
  readonly withoutBudgetHours: number;
  // Cronómetros abiertos más de 10 h (S2): hay que revisarlos.
  readonly openOver10h: readonly {
    readonly alias: string;
    readonly taskId: string;
    readonly openHours: number;
  }[];
}

// Parte 13 (informe mensual): una fila por SESIÓN dentro del ámbito. Es una vista INTERNA del dominio: lleva el
// identificador del técnico y la tarea para que el servicio de informes busque nombres; quien la use no debe
// sacarla tal cual hacia el modelo (D1).
export interface SessionHoursEntry {
  readonly ownerId: string;
  readonly alias: string;
  readonly sessionId: string;
  readonly taskId: string;
  readonly task: Task | undefined;
  readonly startedAt: Date;
  // null si la sesión sigue abierta (su duración se mide hasta el reloj del servicio).
  readonly endedAt: Date | null;
  // Duración real de TODA la sesión y horas imputadas a toda ella (con el reparto entre las simultáneas del
  // mismo técnico), en milisegundos exactos.
  readonly realMs: number;
  readonly imputedMs: number;
}

export interface SessionRowsRequest {
  // Días de Madrid «AAAA-MM-DD», ambos incluidos, aplicados al DÍA DE INICIO de la sesión.
  readonly from: string;
  readonly to: string;
  // Ámbito pedido: sin indicar, el más estrecho («propio»); «equipo» solo si la política lo permite.
  readonly relation?: "propio" | "equipo";
  // Filtro por alias del técnico (nunca por tecnico_id).
  readonly technicianAlias?: string;
  readonly clientId?: string;
  readonly projectId?: string;
  readonly budgetId?: string;
  readonly blockId?: string;
  // Motivo de Dirección para el detalle por técnico (D2); queda auditado.
  readonly reason?: string;
}

export interface SessionRowsResult {
  // false: el ámbito solo permite resúmenes (Dirección sin motivo); quien llame no debe mostrar técnicos.
  readonly detail: boolean;
  readonly scope: Scope;
  readonly entries: readonly SessionHoursEntry[];
}
