// Parte 12, T3 (S3): reparto del tiempo entre sesiones simultáneas de un mismo técnico. Función pura: sin
// reloj, sin E/S y sin dependencias externas.
//
// Algoritmo: se ordenan los instantes de inicio y fin de todas las sesiones. Entre dos instantes consecutivos
// (un «tramo») el conjunto de sesiones en marcha no cambia. Si en un tramo de L milisegundos corren k sesiones,
// cada una recibe L/k. Como L puede no ser divisible entre k, se usa aritmética entera: cada sesión recibe
// floor(L/k) y los (L mod k) milisegundos sobrantes se dan de uno en uno a las primeras sesiones en un orden
// estable (taskId, inicio, fin, posición de entrada). Así la suma de un tramo es exactamente L, y la suma total
// es exactamente el tiempo realmente trabajado (la unión de los intervalos), sin contar dos veces el solape.
// Nunca se imputa de más: una sesión recibe como mucho ceil(L/k) <= L en cada tramo en que corre.

export interface WorkSession {
  readonly taskId: string;
  readonly start: Date;
  readonly end: Date;
}

export interface AllocationResult {
  /** Milisegundos imputados a cada sesión, en el mismo orden que la entrada. */
  readonly perSession: readonly number[];
  /** Milisegundos imputados a cada tarea (suma de sus sesiones). */
  readonly perTask: ReadonlyMap<string, number>;
  /** Tiempo realmente trabajado: unión de los intervalos, en milisegundos. */
  readonly workedMs: number;
}

interface Interval {
  readonly index: number;
  readonly taskId: string;
  readonly start: number;
  readonly end: number;
}

function compareStable(a: Interval, b: Interval): number {
  if (a.taskId !== b.taskId) return a.taskId < b.taskId ? -1 : 1;
  return a.start - b.start || a.end - b.end || a.index - b.index;
}

function toIntervals(sessions: readonly WorkSession[]): Interval[] {
  return sessions.map((s, index) => {
    const start = s.start.getTime();
    const end = s.end.getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
      throw new RangeError("Sesión con fechas no válidas: el fin no puede ser anterior al inicio.");
    }
    return { index, taskId: s.taskId, start, end };
  });
}

export function allocateTime(sessions: readonly WorkSession[]): AllocationResult {
  const intervals = toIntervals(sessions);
  const perSession: number[] = intervals.map(() => 0);
  const boundaries = [...new Set(intervals.flatMap((i) => [i.start, i.end]))].sort((a, b) => a - b);
  const stableOrder = [...intervals].sort(compareStable);

  let workedMs = 0;
  for (let b = 0; b + 1 < boundaries.length; b += 1) {
    const from = boundaries[b] as number;
    const to = boundaries[b + 1] as number;
    const running = stableOrder.filter((i) => i.start <= from && i.end >= to);
    if (running.length === 0) continue;
    const length = to - from;
    const base = Math.floor(length / running.length);
    const remainder = length % running.length;
    running.forEach((interval, position) => {
      perSession[interval.index] =
        (perSession[interval.index] as number) + base + (position < remainder ? 1 : 0);
    });
    workedMs += length;
  }

  const perTask = new Map<string, number>();
  intervals.forEach((interval, index) => {
    perTask.set(
      interval.taskId,
      (perTask.get(interval.taskId) ?? 0) + (perSession[index] as number),
    );
  });
  return { perSession, perTask, workedMs };
}
