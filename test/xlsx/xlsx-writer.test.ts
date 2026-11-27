// Escritor de .xlsx en memoria (Parte 13, T1 y T4; S2, S4, S6.5, S9). Datos SINTÉTICOS.
import { describe, expect, it, vi } from "vitest";
import {
  MAX_CELL_LENGTH,
  MAX_COLUMNS,
  MAX_ROWS,
  WorkbookLimitError,
  writeWorkbook,
} from "../../src/xlsx/xlsx-writer.ts";
import { type WorkbookInput } from "../../src/xlsx/workbook.ts";
import { readXlsxParts, sheetParts } from "./xlsx-inspect.ts";

const sample: WorkbookInput = {
  sheets: [
    {
      name: "Registro",
      columns: [
        { header: "Técnico", kind: "text", width: 30 },
        { header: "Horas", kind: "hours", width: 10 },
        { header: "Tareas", kind: "integer" },
      ],
      rows: [
        ["Técnico Ejemplo (TEC-0001)", 1.5, 3],
        ["Sin presupuesto", null, null],
      ],
    },
    {
      name: "Resumen",
      columns: [{ header: "Cliente", kind: "text" }],
      rows: [["Cliente Ejemplo"]],
    },
  ],
};

const oneColumn = [{ header: "H", kind: "text" as const }];
const book = (rows: WorkbookInput["sheets"][number]["rows"]): WorkbookInput => ({
  sheets: [{ name: "Hoja", columns: oneColumn, rows }],
});

describe("writeWorkbook", () => {
  it("genera un zip en memoria con las hojas en el orden dado", async () => {
    const bytes = await writeWorkbook(sample);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect([bytes[0], bytes[1]]).toEqual([0x50, 0x4b]);
    const parts = readXlsxParts(bytes);
    expect(parts.has("[Content_Types].xml")).toBe(true);
    expect(parts.has("xl/styles.xml")).toBe(true);
    const workbookXml = parts.get("xl/workbook.xml") ?? "";
    expect(workbookXml.indexOf('name="Registro"')).toBeGreaterThan(-1);
    expect(workbookXml.indexOf('name="Resumen"')).toBeGreaterThan(
      workbookXml.indexOf('name="Registro"'),
    );
    expect(sheetParts(parts)).toHaveLength(2);
  });

  it("pone la cabecera en negrita, inmoviliza la primera fila y fija los anchos", async () => {
    const parts = readXlsxParts(await writeWorkbook(sample));
    const [registro] = sheetParts(parts);
    expect(parts.get("xl/styles.xml")).toContain("<b/>");
    expect(registro).toMatch(/<pane[^>]*ySplit="1"/u);
    expect(registro).toMatch(/<col [^>]*width="30"/u);
  });

  it("escribe las horas con dos decimales y los números como números", async () => {
    const parts = readXlsxParts(await writeWorkbook(sample));
    expect(parts.get("xl/styles.xml")).toContain('formatCode="0.00"');
    const [registro] = sheetParts(parts);
    const cells = [...(registro ?? "").matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>(.*?)<\/c>)/gu)];
    const byRef = new Map(
      cells.map((match) => [match[1], { attrs: match[2] ?? "", body: match[3] ?? "" }]),
    );
    expect(byRef.get("B2")?.attrs).not.toContain('t="s"');
    expect(byRef.get("B2")?.body).toContain("<v>1.5</v>");
    expect(byRef.get("C2")?.attrs).not.toContain('t="s"');
    expect(byRef.get("C2")?.body).toContain("<v>3</v>");
    expect(byRef.get("A2")?.attrs).toContain('t="s"');
  });

  it("una celda null queda vacía", async () => {
    const [registro] = sheetParts(readXlsxParts(await writeWorkbook(sample)));
    expect(registro).not.toMatch(/<c r="B3"[^>]*>\s*<v>/u);
  });

  it("no cambia un número, aunque sea negativo", async () => {
    const negative: WorkbookInput = {
      sheets: [{ name: "N", columns: [{ header: "H", kind: "hours" }], rows: [[-2.25]] }],
    };
    const [sheet] = sheetParts(readXlsxParts(await writeWorkbook(negative)));
    expect(sheet).toContain("<v>-2.25</v>");
  });

  // El zip del .xlsx guarda la hora de generación en las cabeceras (formato DOS, 2 s de resolución): sin fijar el
  // reloj, dos generaciones separadas por un cambio de ventana de 2 s difieren en unos pocos bytes aunque el
  // contenido sea idéntico. Con el reloj fijo, el resto del archivo es determinista byte a byte.
  it("genera los mismos bytes para el mismo libro con el reloj fijo", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-26T12:00:00.000Z"));
    try {
      const first = await writeWorkbook(sample);
      vi.setSystemTime(new Date("2026-11-26T12:00:01.000Z"));
      const second = await writeWorkbook(sample);
      expect(Buffer.from(first).equals(Buffer.from(second))).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  describe("límites defensivos", () => {
    it("rechaza demasiadas filas sin truncar", async () => {
      const rows = Array.from({ length: MAX_ROWS + 1 }, () => ["x"]);
      await expect(writeWorkbook(book(rows))).rejects.toBeInstanceOf(WorkbookLimitError);
    });

    it("rechaza demasiadas columnas", async () => {
      const columns = Array.from({ length: MAX_COLUMNS + 1 }, (_, index) => ({
        header: `C${String(index)}`,
        kind: "text" as const,
      }));
      await expect(
        writeWorkbook({ sheets: [{ name: "Hoja", columns, rows: [] }] }),
      ).rejects.toBeInstanceOf(WorkbookLimitError);
    });

    it("rechaza una celda de texto más larga que el máximo de Excel", async () => {
      await expect(writeWorkbook(book([["x".repeat(MAX_CELL_LENGTH + 1)]]))).rejects.toBeInstanceOf(
        WorkbookLimitError,
      );
      await expect(writeWorkbook(book([["x".repeat(MAX_CELL_LENGTH)]]))).resolves.toBeInstanceOf(
        Uint8Array,
      );
    });

    it("cuenta la longitud tras añadir la comilla de neutralización", async () => {
      const text = "=" + "x".repeat(MAX_CELL_LENGTH - 1);
      await expect(writeWorkbook(book([[text]]))).rejects.toBeInstanceOf(WorkbookLimitError);
    });

    it("rechaza una fila con otro número de celdas que de columnas", async () => {
      await expect(writeWorkbook(book([["a", "b"]]))).rejects.toBeInstanceOf(WorkbookLimitError);
    });

    it("rechaza un tipo de celda que no coincide con la columna", async () => {
      await expect(writeWorkbook(book([[5]]))).rejects.toBeInstanceOf(WorkbookLimitError);
      const numeric: WorkbookInput = {
        sheets: [{ name: "Hoja", columns: [{ header: "H", kind: "hours" }], rows: [["=1+1"]] }],
      };
      await expect(writeWorkbook(numeric)).rejects.toBeInstanceOf(WorkbookLimitError);
    });

    it("rechaza números no finitos y enteros con decimales", async () => {
      const hours: WorkbookInput = {
        sheets: [{ name: "Hoja", columns: [{ header: "H", kind: "hours" }], rows: [[Number.NaN]] }],
      };
      await expect(writeWorkbook(hours)).rejects.toBeInstanceOf(WorkbookLimitError);
      const integer: WorkbookInput = {
        sheets: [{ name: "Hoja", columns: [{ header: "H", kind: "integer" }], rows: [[1.5]] }],
      };
      await expect(writeWorkbook(integer)).rejects.toBeInstanceOf(WorkbookLimitError);
    });

    it("rechaza un nombre de hoja que Excel no admite", async () => {
      for (const name of ["", "x".repeat(32), "a/b", "a[b", "'a", "a:b"]) {
        await expect(
          writeWorkbook({ sheets: [{ name, columns: oneColumn, rows: [] }] }),
        ).rejects.toBeInstanceOf(WorkbookLimitError);
      }
    });
  });
});
