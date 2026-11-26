// Neutralización de fórmulas (Parte 13, T4; S4, S6.5, S7, refuerzo V3: «no confiar solo en prefijos simples»).
// Todo texto de una celda es dato NO fiable. Datos SINTÉTICOS.
import { describe, expect, it } from "vitest";
import { neutralizeText } from "../../src/xlsx/neutralize.ts";

describe("neutralizeText", () => {
  it.each([
    "=1+1",
    "@SUM(1+1)",
    "-2+3",
    "+cmd|' /C calc'!A0",
    '=HYPERLINK("http://x","y")',
    "\t=1",
    "\r=1",
    "\n=1",
    "\t",
    "\rabc",
    "  =1+1",
    "​=1+1",
    "﻿=1+1",
    " =1+1",
    " ​\t =1+1",
    "＝1+1",
    "＋1",
    "－1",
    "＠SUM(1)",
    "=cmd",
    "=CMD",
  ])("antepone una comilla simple a %j", (hostile) => {
    expect(neutralizeText(hostile)).toBe(`'${hostile}`);
  });

  it.each([
    "TEC-0001",
    "Ana Ejemplo",
    "Sin presupuesto",
    "a=b",
    "x+y",
    "",
    "1+1",
    "'=1",
    "Tarea - parte 2",
  ])("deja igual el texto inofensivo %j", (text) => {
    expect(neutralizeText(text)).toBe(text);
  });

  it("elimina los caracteres no válidos en XML", () => {
    expect(neutralizeText("a\u0000b\u0008c\u000Bd\u000Ce\u000Ef\u001Fg")).toBe("abcdefg");
    expect(neutralizeText("x\uD800y\uDC00z")).toBe("xyz");
    expect(neutralizeText("a￾b￿c")).toBe("abc");
  });

  it("conserva tabulador, salto de línea y emoji válido en medio del texto", () => {
    expect(neutralizeText("a\tb\nc 😀")).toBe("a\tb\nc 😀");
  });

  it("neutraliza tras quitar los controles no válidos del principio", () => {
    expect(neutralizeText("\u0000=1+1")).toBe("'=1+1");
  });

  it("es idempotente", () => {
    const once = neutralizeText("=1+1");
    expect(neutralizeText(once)).toBe(once);
  });
});
