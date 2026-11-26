// Periodos de mes (Parte 10, T5; D11): «una vez cerrado, nadie puede modificar tareas ni horas de ese
// periodo». El estado de un mes es `abierto` o `cerrado`; un mes sin registro está abierto. La clave de un
// mes es su primer día en UTC con forma `AAAA-MM-01`. Adaptadores: en memoria y PostgreSQL (app.month_periods).
import type { ChangeEvent } from "./audit-changes.ts";
import { madridDay } from "./time/madrid-time.ts";

export type PeriodState = "abierto" | "cerrado";

export interface PeriodChange {
  // Clave del mes: primer día en UTC, `AAAA-MM-01`.
  readonly month: string;
  readonly state: PeriodState;
  // Identificador interno de quien lo cambia (nunca un nombre ni el subject).
  readonly changedBy: string;
  readonly changedAt: Date;
}

// Parte 12, B2: al cerrar un mes se cierran las sesiones abiertas que EMPEZARON en él (mes de Madrid). Las que
// empezaron en [startsFrom, startsBefore) se cierran en `endedAt` (el menor del instante del cierre y
// `startsBefore`, el primer instante del mes siguiente en Madrid); `eventFor` da la auditoría de cada una.
export interface SessionClosure {
  readonly startsFrom: Date;
  readonly startsBefore: Date;
  readonly endedAt: Date;
  readonly eventFor: (sessionId: string) => ChangeEvent;
}

export interface PeriodRepository {
  // Un mes sin registro está abierto.
  getState(month: string): Promise<PeriodState>;
  // Fija el estado del mes (crea o actualiza el registro).
  setState(change: PeriodChange): Promise<void>;
  // S9 (L18): fija el estado y, en la MISMA transacción, registra la auditoría del cambio: si falla cualquiera
  // de los dos, no se aplica ninguno y el error se propaga.
  setStateAudited(change: PeriodChange, event: ChangeEvent): Promise<void>;
  // Parte 12, B2: cierra el mes (`change.state` = cerrado) Y las sesiones abiertas de `closure`, con la
  // auditoría del mes y de cada sesión, todo en UNA operación atómica: si falla cualquier paso no se aplica
  // nada y el error se propaga. Devuelve cuántas sesiones se cerraron.
  closeMonthAudited(
    change: PeriodChange,
    event: ChangeEvent,
    closure: SessionClosure,
  ): Promise<number>;
}

// Cerrar un mes cerrado o reabrir uno abierto no es un efecto silencioso: se rechaza con este código.
export class PeriodStateError extends Error {
  readonly code = "estado_sin_cambio";

  constructor(message: string) {
    super(message);
    this.name = "PeriodStateError";
  }
}

const MONTH_KEY = /^(\d{4})-(\d{2})-01$/;

// Clave del mes de una fecha, calculada siempre en UTC (no depende de la zona horaria del servidor).
export function monthOf(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}-01`;
}

// Una clave válida es `AAAA-MM-01` con un mes real (01 a 12).
export function isMonthKey(value: string): boolean {
  const match = MONTH_KEY.exec(value);
  if (match === null) return false;
  const month = Number(match[2]);
  return month >= 1 && month <= 12;
}

// Primer instante (UTC) en que, en Europe/Madrid, el día local es >= `day` (`AAAA-MM-DD`). El día local solo
// avanza con el tiempo, así que se busca con una búsqueda binaria; no depende de la zona del servidor ni del
// cambio de hora.
function firstInstantOfMadridDay(day: string): Date {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const nominal = Date.UTC(year, month - 1, date);
  let low = nominal - 30 * 3_600_000; // seguro anterior al día local
  let high = nominal + 30 * 3_600_000; // seguro dentro o después del día local
  while (high - low > 1) {
    const middle = low + Math.floor((high - low) / 2);
    if (madridDay(new Date(middle)) < day) low = middle;
    else high = middle;
  }
  return new Date(high);
}

// Límites de un mes en hora de Madrid: [from, before). `month` es una clave `AAAA-MM-01` ya validada.
export function madridMonthBounds(month: string): { readonly from: Date; readonly before: Date } {
  const [year, monthNumber] = month.split("-").map(Number) as [number, number];
  const next = new Date(Date.UTC(year, monthNumber, 1)).toISOString().slice(0, 10);
  return { from: firstInstantOfMadridDay(month), before: firstInstantOfMadridDay(next) };
}
