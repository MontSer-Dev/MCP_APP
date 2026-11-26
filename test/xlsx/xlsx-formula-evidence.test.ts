// EVIDENCIA de la neutralización de fórmulas (Parte 13, T4; S4, S6.5, S7 «probar en lectores y conservar
// evidencia»). Se inspecciona el XML REAL del .xlsx generado y se relee con `read-excel-file` (el lector de la
// Parte 11). No se abre Excel: eso NO está comprobado aquí. Datos SINTÉTICOS.
import readXlsxFile from "read-excel-file/node";
import { describe, expect, it } from "vitest";
import { type WorkbookInput } from "../../src/xlsx/workbook.ts";
import { writeWorkbook } from "../../src/xlsx/xlsx-writer.ts";
import { readXlsxParts, sheetParts, type XlsxParts } from "./xlsx-inspect.ts";

const HOSTILE = [
  "=1+1",
  "@SUM(1+1)",
  "-2+3",
  "+cmd|' /C calc'!A0",
  '=HYPERLINK("http://x","y")',
  "\t=1",
  "\r=1",
  "\n=1",
  "  =1+1",
  "​=1+1",
  "﻿=1+1",
  " =1+1",
  "＝1+1",
  "＠SUM(1)",
  "=cmd|' /C calc'!A0",
];

function hostileBook(): WorkbookInput {
  return {
    sheets: [
      {
        name: "Registro",
        columns: [
          { header: "Título", kind: "text" },
          { header: "Técnico", kind: "text" },
          { header: "Horas", kind: "hours" },
        ],
        rows: HOSTILE.map((text) => [text, `=TEC ${text}`, 1.25]),
      },
      {
        name: "Resumen",
        columns: [{ header: "=HEADER()", kind: "text" }],
        rows: HOSTILE.map((text) => [text]),
      },
    ],
  };
}

// Valor de cada celda de texto del libro: la cadena compartida a la que apunta (`t="s"`).
function sharedStrings(parts: XlsxParts): string[] {
  const xml = parts.get("xl/sharedStrings.xml") ?? "";
  return [...xml.matchAll(/<si>(.*?)<\/si>/gsu)].map((match) => match[1] ?? "");
}

describe("evidencia de neutralización en el XML del .xlsx", () => {
  it("no hay ningún elemento <f> (fórmula) en ninguna hoja", async () => {
    const parts = readXlsxParts(await writeWorkbook(hostileBook()));
    const sheets = sheetParts(parts);
    expect(sheets).toHaveLength(2);
    for (const xml of sheets) {
      expect(xml).not.toMatch(/<f[\s>/]/u);
      expect(xml).not.toContain("<f");
    }
  });

  it('cada celda de texto es una cadena compartida (t="s"), nunca t="str", t="n" ni t="e"', async () => {
    const parts = readXlsxParts(await writeWorkbook(hostileBook()));
    const [registro, resumen] = sheetParts(parts);
    for (const xml of [registro ?? "", resumen ?? ""]) {
      const types = [...xml.matchAll(/<c r="([A-Z]+)(\d+)"([^>]*)>/gu)].map((match) => ({
        column: match[1],
        attrs: match[3] ?? "",
      }));
      expect(types.length).toBeGreaterThan(0);
      for (const { column, attrs } of types) {
        expect(attrs).not.toMatch(/t="(str|e|b|n)"/u);
        // Las columnas A y B del Registro y la A del Resumen son de texto; la C del Registro es numérica.
        if (xml === resumen || column !== "C") expect(attrs).toContain('t="s"');
      }
    }
  });

  it("todas las cadenas hostiles quedan guardadas con la comilla simple delante", async () => {
    const parts = readXlsxParts(await writeWorkbook(hostileBook()));
    const stored = sharedStrings(parts);
    for (const text of HOSTILE) {
      const escaped = `'${text}`
        .replace(/&/gu, "&amp;")
        .replace(/</gu, "&lt;")
        .replace(/>/gu, "&gt;");
      expect(stored.some((item) => item.includes(escaped))).toBe(true);
    }
    // Ninguna cadena guardada empieza (tras `<t ...>`) por un carácter de fórmula.
    for (const item of stored) {
      const text = item.replace(/^<t[^>]*>/u, "");
      expect(text).not.toMatch(/^[=+\-@]/u);
    }
  });

  it("releído con read-excel-file, las celdas son TEXTO con la comilla delante y las horas un número", async () => {
    const bytes = await writeWorkbook(hostileBook());
    const sheets = await readXlsxFile(Buffer.from(bytes));
    const registro = sheets.find((sheet) => sheet.sheet === "Registro");
    expect(registro).toBeDefined();
    const rows = (registro?.data ?? []).slice(1);
    expect(rows).toHaveLength(HOSTILE.length);
    rows.forEach((row, index) => {
      const hostile = HOSTILE[index] ?? "";
      expect(row[0]).toBe(`'${hostile}`);
      expect(typeof row[0]).toBe("string");
      expect(row[1]).toBe(`'=TEC ${hostile}`);
      expect(row[2]).toBe(1.25);
    });
    const resumen = sheets.find((sheet) => sheet.sheet === "Resumen");
    expect(resumen?.data[0]?.[0]).toBe("'=HEADER()");
  });

  it("un texto inofensivo no lleva comilla", async () => {
    const book: WorkbookInput = {
      sheets: [
        { name: "Hoja", columns: [{ header: "Alias", kind: "text" }], rows: [["TEC-0001"]] },
      ],
    };
    const sheets = await readXlsxFile(Buffer.from(await writeWorkbook(book)));
    expect(sheets[0]?.data[1]?.[0]).toBe("TEC-0001");
  });

  it("estructura mínima de un archivo que Excel abre: tipos de contenido, relaciones, hojas y estilos", async () => {
    const parts = readXlsxParts(await writeWorkbook(hostileBook()));
    const types = parts.get("[Content_Types].xml") ?? "";
    for (const needed of [
      "workbook.xml",
      "styles.xml",
      "sharedStrings.xml",
      "sheet1.xml",
      "sheet2.xml",
    ]) {
      expect(types).toContain(needed);
    }
    const rels = parts.get("xl/_rels/workbook.xml.rels") ?? "";
    for (const target of [
      "worksheets/sheet1.xml",
      "worksheets/sheet2.xml",
      "styles.xml",
      "sharedStrings.xml",
    ]) {
      expect(rels).toContain(`Target="${target}"`);
    }
    expect(parts.get("_rels/.rels")).toContain("xl/workbook.xml");
    expect(parts.get("xl/workbook.xml")).toContain('name="Resumen"');
  });
});
