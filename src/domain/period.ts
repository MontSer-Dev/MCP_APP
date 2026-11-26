// Periodos de mes (Parte 10, T5; D11): «una vez cerrado, nadie puede modificar tareas ni horas de ese
// periodo». El estado de un mes es `abierto` o `cerrado`; un mes sin registro está abierto. La clave de un
// mes es su primer día en UTC con forma `AAAA-MM-01`. Adaptadores: en memoria y PostgreSQL (app.month_periods).
import type { ChangeEvent } from "./audit-changes.ts";

export type PeriodState = "abierto" | "cerrado";

export interface PeriodChange {
  // Clave del mes: primer día en UTC, `AAAA-MM-01`.
  readonly month: string;
  readonly state: PeriodState;
  // Identificador interno de quien lo cambia (nunca un nombre ni el subject).
  readonly changedBy: string;
  readonly changedAt: Date;
}

export interface PeriodRepository {
  // Un mes sin registro está abierto.
  getState(month: string): Promise<PeriodState>;
  // Fija el estado del mes (crea o actualiza el registro).
  setState(change: PeriodChange): Promise<void>;
  // S9 (L18): fija el estado y, en la MISMA transacción, registra la auditoría del cambio: si falla cualquiera
  // de los dos, no se aplica ninguno y el error se propaga.
  setStateAudited(change: PeriodChange, event: ChangeEvent): Promise<void>;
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
