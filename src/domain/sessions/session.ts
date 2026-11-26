// Entidad sesión de trabajo del dominio (Parte 12; migración 010, tabla app.work_sessions). Se guardan los
// inicios y finales reales (UTC, hora del servidor); el reparto del tiempo se calcula aparte. No importa nada
// de mcp-use, de PostgreSQL ni de Zod.

// Máximo de sesiones abiertas a la vez por técnico (S2).
export const MAX_OPEN_SESSIONS = 2;
// Duración máxima de una sesión corregida (7 días). Es un tope de seguridad contra erratas, no una regla de
// negocio del plan: lo fija el orquestador tras la verificación independiente y el responsable puede cambiarlo.
export const MAX_SESSION_MS = 7 * 24 * 60 * 60 * 1000;

export interface WorkSession {
  readonly id: string;
  readonly taskId: string;
  readonly ownerId: string;
  readonly startedAt: Date;
  // null mientras la sesión sigue abierta.
  readonly endedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly deletedAt: Date | null;
}

// Cambios de una corrección (S4): solo inicio y fin; ningún otro campo se puede cambiar.
export interface SessionCorrection {
  readonly startedAt?: Date;
  readonly endedAt?: Date;
}

// Máximo de sesiones que coinciden en un mismo instante. Los intervalos son [inicio, fin): una sesión que
// termina justo cuando otra empieza no coincide con ella. Una sesión abierta no termina nunca.
export function maxSimultaneous(sessions: readonly WorkSession[]): number {
  const edges = sessions.flatMap((s) => [
    { at: s.startedAt.getTime(), delta: 1 },
    { at: s.endedAt?.getTime() ?? Infinity, delta: -1 },
  ]);
  // A igualdad de instante, primero las salidas (-1) y después las entradas (+1).
  edges.sort((a, b) => a.at - b.at || a.delta - b.delta);
  let current = 0;
  let max = 0;
  for (const edge of edges) {
    current += edge.delta;
    max = Math.max(max, current);
  }
  return max;
}

// ¿Dos intervalos de sesión se solapan en algún instante? Mismo criterio [inicio, fin).
export function overlaps(a: WorkSession, b: WorkSession): boolean {
  return (
    a.startedAt.getTime() < (b.endedAt?.getTime() ?? Infinity) &&
    b.startedAt.getTime() < (a.endedAt?.getTime() ?? Infinity)
  );
}

// ¿Dejaría `candidate` más de `max` sesiones simultáneas junto a las `others` del mismo técnico? Solo cuentan
// las que se solapan con ella, y la propia sesión (mismo id) se sustituye por `candidate`.
export function exceedsSimultaneous(
  candidate: WorkSession,
  others: readonly WorkSession[],
  max: number,
): boolean {
  const relevant = others.filter((s) => s.id !== candidate.id && overlaps(s, candidate));
  return maxSimultaneous([candidate, ...relevant]) > max;
}
