// Parte 12, T3 (S3, S6.3): reparto del tiempo entre sesiones simultáneas de un mismo técnico. Datos sintéticos.
import { describe, expect, it } from "vitest";
import { allocateTime, type WorkSession } from "../../../src/domain/time/allocation.ts";

const HOUR = 3_600_000;
const at = (hour: number, minute = 0): Date => new Date(Date.UTC(2026, 5, 10, hour, minute));
const session = (taskId: string, start: Date, end: Date): WorkSession => ({ taskId, start, end });

describe("allocateTime", () => {
  it("ejemplo del plan: A 9-11 y B 10-12 dan 1,5 h y 1,5 h (3 h imputadas por 3 trabajadas)", () => {
    const result = allocateTime([session("A", at(9), at(11)), session("B", at(10), at(12))]);
    expect(result.perSession).toEqual([1.5 * HOUR, 1.5 * HOUR]);
    expect(result.perTask.get("A")).toBe(1.5 * HOUR);
    expect(result.perTask.get("B")).toBe(1.5 * HOUR);
    expect(result.workedMs).toBe(3 * HOUR);
  });

  it("reparte el resto entero de forma determinista: 1 ms entre dos sesiones va a la primera por taskId", () => {
    const result = allocateTime([
      session("B", at(9), new Date(at(9).getTime() + 1)),
      session("A", at(9), new Date(at(9).getTime() + 1)),
    ]);
    expect(result.perSession).toEqual([0, 1]);
    expect(result.workedMs).toBe(1);
  });

  it("es general para k = 3: tres sesiones iguales de 1 h reciben 20 min cada una", () => {
    const result = allocateTime([
      session("A", at(9), at(10)),
      session("B", at(9), at(10)),
      session("C", at(9), at(10)),
    ]);
    expect(result.perSession).toEqual([HOUR / 3, HOUR / 3, HOUR / 3]);
  });

  it("sin solape cada sesión recibe su duración; una sesión de duración cero recibe 0", () => {
    const result = allocateTime([
      session("A", at(9), at(10)),
      session("B", at(11), at(11)),
      session("C", at(12), at(13)),
    ]);
    expect(result.perSession).toEqual([HOUR, 0, HOUR]);
    expect(result.workedMs).toBe(2 * HOUR);
  });

  it("dos sesiones de la misma tarea se suman por tarea", () => {
    const result = allocateTime([session("A", at(9), at(10)), session("A", at(10), at(11))]);
    expect(result.perTask.get("A")).toBe(2 * HOUR);
  });

  it("sin sesiones no hay tiempo", () => {
    expect(allocateTime([])).toEqual({ perSession: [], perTask: new Map(), workedMs: 0 });
  });

  it("rechaza una sesión cuyo fin es anterior al inicio", () => {
    expect(() => allocateTime([session("A", at(10), at(9))])).toThrow(RangeError);
  });
});
