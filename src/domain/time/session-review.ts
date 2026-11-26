// Parte 12, T5 (S6.7, S2): una sesión de más de 10 horas de duración real queda marcada para revisión.
// Estrictamente mayor: exactamente 10 h no se marca. Una sesión abierta (sin fin) se mide contra `now`, que
// llega como argumento (reloj inyectable): esta función nunca lee el reloj.

export const REVIEW_THRESHOLD_MS = 10 * 3_600_000;

export interface ReviewableSession {
  readonly start: Date;
  /** `null` si la sesión sigue abierta. */
  readonly end: Date | null;
}

export function needsReview(session: ReviewableSession, now: Date): boolean {
  const end = session.end ?? now;
  return end.getTime() - session.start.getTime() > REVIEW_THRESHOLD_MS;
}
