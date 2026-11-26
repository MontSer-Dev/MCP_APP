// Parte 12, T5 (S6.7, S2): una sesión de MÁS de 10 h queda marcada para revisión. Reloj inyectado.
import { describe, expect, it } from "vitest";
import { needsReview } from "../../../src/domain/time/session-review.ts";

const HOUR = 3_600_000;
const start = new Date(Date.UTC(2026, 5, 10, 8, 0));
const after = (ms: number): Date => new Date(start.getTime() + ms);
const now = after(0);

describe("needsReview", () => {
  it("exactamente 10 h no se marca; 10 h y 1 ms sí", () => {
    expect(needsReview({ start, end: after(10 * HOUR) }, now)).toBe(false);
    expect(needsReview({ start, end: after(10 * HOUR + 1) }, now)).toBe(true);
  });

  it("una sesión corta no se marca", () => {
    expect(needsReview({ start, end: after(HOUR) }, now)).toBe(false);
  });

  it("una sesión abierta se mide contra el `now` recibido", () => {
    expect(needsReview({ start, end: null }, after(10 * HOUR))).toBe(false);
    expect(needsReview({ start, end: null }, after(10 * HOUR + 1))).toBe(true);
  });

  it("una sesión cerrada ignora `now`", () => {
    expect(needsReview({ start, end: after(HOUR) }, after(50 * HOUR))).toBe(false);
  });
});
