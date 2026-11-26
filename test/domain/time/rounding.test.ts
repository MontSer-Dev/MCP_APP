// Parte 12, T5 (S6.6): redondeo a 2 decimales con el método del resto mayor. Datos sintéticos.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { roundHoursLargestRemainder } from "../../../src/domain/time/rounding.ts";

const HOUR = 3_600_000;
const CENTI = 36_000; // 0,01 h en milisegundos

describe("roundHoursLargestRemainder", () => {
  it("tres partes iguales de 1 h entre tres tareas: 0,33 + 0,33 + 0,33 no cuadra, se ajusta a 0,34 + 0,33 + 0,33", () => {
    const result = roundHoursLargestRemainder([HOUR / 3, HOUR / 3, HOUR / 3]);
    expect(result.totalHours).toBe(1);
    expect(result.rowsHours).toEqual([0.34, 0.33, 0.33]);
  });

  it("el ejemplo del plan queda en 1,5 y 1,5", () => {
    expect(roundHoursLargestRemainder([1.5 * HOUR, 1.5 * HOUR]).rowsHours).toEqual([1.5, 1.5]);
  });

  it("el resto va a la fila con mayor parte perdida; a igualdad, a la primera", () => {
    // 0,0149 h, 0,0152 h, 0,0149 h: total 0,0450 -> 0,05; suelos 1+1+1=3; falta 2 -> filas 1 (0,52) y 0 (0,49, primera).
    const rows = [0.0149 * HOUR, 0.0152 * HOUR, 0.0149 * HOUR];
    expect(roundHoursLargestRemainder(rows).rowsHours).toEqual([0.02, 0.02, 0.01]);
  });

  it("sin filas el total es 0", () => {
    expect(roundHoursLargestRemainder([])).toEqual({ rowsHours: [], totalHours: 0 });
  });

  it("rechaza milisegundos negativos o no enteros", () => {
    expect(() => roundHoursLargestRemainder([-1])).toThrow(RangeError);
    expect(() => roundHoursLargestRemainder([1.5])).toThrow(RangeError);
  });

  it("propiedad: la suma de filas redondeadas = total redondeado y cada fila difiere como mucho 0,01 h", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 50 * HOUR }), { maxLength: 12 }), (rows) => {
        const result = roundHoursLargestRemainder(rows);
        const sumCenti = result.rowsHours.reduce((a, h) => a + Math.round(h * 100), 0);
        const totalCenti = Math.round(result.totalHours * 100);
        const expectedTotal = Math.floor(
          (2 * rows.reduce((a, b) => a + b, 0) + CENTI) / (2 * CENTI),
        );
        return (
          sumCenti === totalCenti &&
          totalCenti === expectedTotal &&
          rows.every((ms, i) => Math.abs((result.rowsHours[i] as number) * HOUR - ms) < CENTI)
        );
      }),
      { numRuns: 1000 },
    );
  });
});
