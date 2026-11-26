// Tipos de entrada y salida del servicio de horas (Parte 12). La salida contiene SOLO los campos autorizados
// (D1): horas, vínculos del catálogo y alias del técnico. Nunca nombres, tecnico_id ni subject, y nunca el
// título ni la descripción de una tarea (son datos no fiables que no hace falta devolver al modelo).
import type { Role } from "../authorization.ts";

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
