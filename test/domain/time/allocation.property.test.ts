// Parte 12, T4 (S6.4): prueba de propiedad del reparto con fast-check (>= 1000 casos por propiedad). Si una
// propiedad falla, fast-check muestra la semilla y el contraejemplo reducido para reproducirlo.
import fc from "fast-check";
import { describe, it } from "vitest";
import { allocateTime, type WorkSession } from "../../../src/domain/time/allocation.ts";

const BASE = Date.UTC(2026, 5, 10, 0, 0, 0);
const sessionArb = fc
  .record({
    taskId: fc.constantFrom("A", "B", "C", "D"),
    start: fc.integer({ min: 0, max: 20_000 }),
    length: fc.integer({ min: 0, max: 20_000 }),
  })
  .map(({ taskId, start, length }): WorkSession => ({
    taskId,
    start: new Date(BASE + start),
    end: new Date(BASE + start + length),
  }));
const sessionsArb = fc.array(sessionArb, { maxLength: 8 });
const RUNS = { numRuns: 1000 };

// Tiempo trabajado calculado de forma independiente: unión de intervalos ordenando por inicio.
function unionMs(sessions: readonly WorkSession[]): number {
  const sorted = sessions
    .map((s) => [s.start.getTime(), s.end.getTime()] as const)
    .sort((a, b) => a[0] - b[0]);
  let total = 0;
  let curEnd = -Infinity;
  for (const [start, end] of sorted) {
    const from = Math.max(start, curEnd);
    if (end > from) total += end - from;
    curEnd = Math.max(curEnd, end);
  }
  return total;
}

describe("allocateTime (propiedades)", () => {
  it("la suma imputada es igual al tiempo realmente trabajado (unión de intervalos)", () => {
    fc.assert(
      fc.property(sessionsArb, (sessions) => {
        const result = allocateTime(sessions);
        const sum = result.perSession.reduce((a, b) => a + b, 0);
        return sum === unionMs(sessions) && result.workedMs === sum;
      }),
      RUNS,
    );
  });

  it("ninguna sesión recibe negativo ni más que su propia duración", () => {
    fc.assert(
      fc.property(sessionsArb, (sessions) => {
        const result = allocateTime(sessions);
        return sessions.every((s, i) => {
          const got = result.perSession[i] as number;
          return Number.isInteger(got) && got >= 0 && got <= s.end.getTime() - s.start.getTime();
        });
      }),
      RUNS,
    );
  });

  it("el resultado no depende del orden de entrada", () => {
    const key = (s: WorkSession): string =>
      [s.taskId, String(s.start.getTime()), String(s.end.getTime())].join("|");
    fc.assert(
      fc.property(sessionsArb, fc.infiniteStream(fc.nat()), (sessions, randoms) => {
        const shuffled = [...sessions];
        const it = randoms[Symbol.iterator]();
        for (let i = shuffled.length - 1; i > 0; i -= 1) {
          const j = (it.next().value as number) % (i + 1);
          [shuffled[i], shuffled[j]] = [shuffled[j] as WorkSession, shuffled[i] as WorkSession];
        }
        const a = allocateTime(sessions);
        const b = allocateTime(shuffled);
        const rows = (list: readonly WorkSession[], r: readonly number[]): string[] =>
          list.map((s, i) => `${key(s)}=${String(r[i])}`).sort();
        const tasksEqual =
          JSON.stringify([...a.perTask].sort()) === JSON.stringify([...b.perTask].sort());
        return (
          tasksEqual &&
          a.workedMs === b.workedMs &&
          JSON.stringify(rows(sessions, a.perSession)) ===
            JSON.stringify(rows(shuffled, b.perSession))
        );
      }),
      RUNS,
    );
  });
});
