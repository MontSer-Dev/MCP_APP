// Parte 12, T5 (S6.5, S2): hora de Europe/Madrid solo para mostrar y agrupar; el cálculo es siempre en UTC.
import { describe, expect, it } from "vitest";
import {
  formatMadrid,
  madridDay,
  madridMonth,
  splitByMadridDay,
} from "../../../src/domain/time/madrid-time.ts";

const utc = (y: number, mo: number, d: number, h = 0, mi = 0): Date =>
  new Date(Date.UTC(y, mo - 1, d, h, mi));
const HOUR = 3_600_000;

describe("hora de Madrid", () => {
  it("formatea y agrupa en horario de verano (UTC+2) y de invierno (UTC+1)", () => {
    expect(formatMadrid(utc(2026, 7, 1, 10, 30))).toBe("2026-07-01 12:30");
    expect(formatMadrid(utc(2026, 1, 15, 10, 30))).toBe("2026-01-15 11:30");
    expect(madridDay(utc(2026, 6, 30, 22, 30))).toBe("2026-07-01");
    expect(madridMonth(utc(2026, 6, 30, 22, 30))).toBe("2026-07");
    expect(madridMonth(utc(2026, 12, 31, 23, 30))).toBe("2027-01");
  });

  it("no usa la hora 24: la medianoche local es 00:00", () => {
    expect(formatMadrid(utc(2026, 1, 14, 23, 0))).toBe("2026-01-15 00:00");
  });

  it("parte una sesión que pasa de medianoche en dos días locales", () => {
    const parts = splitByMadridDay(utc(2026, 1, 15, 22, 0), utc(2026, 1, 16, 1, 0));
    expect(parts.map((p) => [p.day, p.milliseconds])).toEqual([
      ["2026-01-15", 1 * HOUR],
      ["2026-01-16", 2 * HOUR],
    ]);
    expect(parts[0]?.end.toISOString()).toBe("2026-01-15T23:00:00.000Z");
  });

  it("día de marzo con cambio de hora (23 h): el tiempo real es el de UTC", () => {
    // 2026-03-29 00:00 Madrid (UTC+1) = 2026-03-28T23:00Z; a las 02:00 locales pasan a ser las 03:00.
    const parts = splitByMadridDay(utc(2026, 3, 28, 23, 0), utc(2026, 3, 29, 22, 0));
    expect(parts.map((p) => [p.day, p.milliseconds])).toEqual([["2026-03-29", 23 * HOUR]]);
    expect(formatMadrid(utc(2026, 3, 29, 0, 59))).toBe("2026-03-29 01:59");
    expect(formatMadrid(utc(2026, 3, 29, 1, 0))).toBe("2026-03-29 03:00");
  });

  it("día de octubre con cambio de hora (25 h): el tiempo real es el de UTC", () => {
    // 2026-10-25 00:00 Madrid (UTC+2) = 2026-10-24T22:00Z; a las 03:00 locales vuelven a ser las 02:00.
    const parts = splitByMadridDay(utc(2026, 10, 24, 22, 0), utc(2026, 10, 25, 23, 0));
    expect(parts.map((p) => [p.day, p.milliseconds])).toEqual([["2026-10-25", 25 * HOUR]]);
    expect(formatMadrid(utc(2026, 10, 25, 0, 59))).toBe("2026-10-25 02:59");
    expect(formatMadrid(utc(2026, 10, 25, 1, 0))).toBe("2026-10-25 02:00");
  });

  it("la suma de los trozos es la duración real aunque cruce un cambio de hora", () => {
    const start = utc(2026, 3, 28, 20, 0);
    const end = utc(2026, 3, 30, 3, 0);
    const parts = splitByMadridDay(start, end);
    expect(parts.reduce((sum, p) => sum + p.milliseconds, 0)).toBe(end.getTime() - start.getTime());
    expect(parts.map((p) => p.day)).toEqual(["2026-03-28", "2026-03-29", "2026-03-30"]);
  });

  it("una sesión vacía no tiene trozos y un fin anterior al inicio se rechaza", () => {
    expect(splitByMadridDay(utc(2026, 1, 1, 8), utc(2026, 1, 1, 8))).toEqual([]);
    expect(() => splitByMadridDay(utc(2026, 1, 1, 9), utc(2026, 1, 1, 8))).toThrow(RangeError);
  });
});
