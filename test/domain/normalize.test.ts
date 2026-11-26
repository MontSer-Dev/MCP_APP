// Normalización de nombres para buscar y para detectar duplicados (Parte 11, S3.1 y S3.10): «comparar
// nombres sin distinguir mayúsculas ni acentos, para que "espana" encuentre "ESPAÑA"». También quita los
// caracteres invisibles (V3: una celda manipulada no puede esconder un duplicado). Datos sintéticos.
import { describe, expect, it } from "vitest";
import { normalizeName } from "../../src/domain/normalize.ts";

describe("normalizeName", () => {
  it.each([
    ["ESPAÑA", "espana"],
    ["España", "espana"],
    ["espana", "espana"],
    ["Árbol Ñandú", "arbol nandu"],
    ["Cliente Ejemplo S.L.", "cliente ejemplo s.l."],
    ["Acme, S.L.", "acme, s.l."],
  ])("«%s» se normaliza a «%s»", (entrada, esperado) => {
    expect(normalizeName(entrada)).toBe(esperado);
  });

  it("«espana» y «ESPAÑA» dan el mismo resultado", () => {
    expect(normalizeName("espana")).toBe(normalizeName("ESPAÑA"));
  });

  it("quita los espacios de los extremos y junta los repetidos", () => {
    expect(normalizeName("  Acme    Ejemplo \t S.L.  ")).toBe("acme ejemplo s.l.");
  });

  it.each([
    ["espacio de ancho cero", "Ac​me"],
    ["marca de orden de bytes", "﻿Acme"],
    ["control de dirección (RLO)", "‮Acme"],
    ["unión de palabras de ancho cero", "A⁠cme"],
    ["guion blando", "Ac­me"],
  ])("ignora un carácter invisible: %s", (_caso, entrada) => {
    expect(normalizeName(entrada)).toBe("acme");
  });

  it.each([
    ["ligadura", "ﬁn", "fin"],
    ["anchura completa", "ＡＣＭＥ", "acme"],
  ])("unifica formas de compatibilidad: %s", (_caso, entrada, esperado) => {
    expect(normalizeName(entrada)).toBe(esperado);
  });

  it("una cadena vacía o solo de espacios e invisibles queda vacía", () => {
    expect(normalizeName("")).toBe("");
    expect(normalizeName("  ​ \t ")).toBe("");
  });

  it("es idempotente", () => {
    const una = normalizeName("  ÁRBOL​  Ñandú ");

    expect(normalizeName(una)).toBe(una);
  });

  it("no mezcla nombres que son distintos de verdad", () => {
    expect(normalizeName("Acme Norte")).not.toBe(normalizeName("Acme Sur"));
  });
});
