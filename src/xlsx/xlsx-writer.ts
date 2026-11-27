// Escritor de .xlsx EN MEMORIA (Parte 13, T1 y T4; S2, S4, S7, S9; biblioteca `write-excel-file` 4.1.1). Nunca
// escribe a disco. Todo texto pasa por `neutralizeText` y se guarda como cadena; los números se guardan como
// números. Los límites se rechazan con un error claro: no se trunca nada en silencio.
import writeXlsxFile, { type Cell, type CellObject, type SheetData } from "write-excel-file/node";
import { neutralizeText } from "./neutralize.ts";
import {
  type CellInput,
  type ColumnInput,
  type SheetInput,
  type WorkbookInput,
} from "./workbook.ts";

// Máximos defensivos: acotan la memoria y el tiempo de una generación.
export const MAX_SHEETS = 10;
export const MAX_ROWS = 50_000;
export const MAX_COLUMNS = 50;
// Máximo de caracteres de una celda en Excel.
export const MAX_CELL_LENGTH = 32_767;
const MAX_SHEET_NAME_LENGTH = 31;
const INVALID_SHEET_NAME = /[[\]:*?/\\]|^'|'$/u;
const HOURS_FORMAT = "0.00";

export class WorkbookLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorkbookLimitError";
  }
}

function checkSheetShape(sheet: SheetInput): void {
  const { name, columns, rows } = sheet;
  if (name.length === 0 || name.length > MAX_SHEET_NAME_LENGTH || INVALID_SHEET_NAME.test(name)) {
    throw new WorkbookLimitError("Nombre de hoja no admitido por Excel.");
  }
  if (columns.length === 0 || columns.length > MAX_COLUMNS) {
    throw new WorkbookLimitError(`Una hoja admite entre 1 y ${String(MAX_COLUMNS)} columnas.`);
  }
  if (rows.length > MAX_ROWS) {
    throw new WorkbookLimitError(`Una hoja admite como máximo ${String(MAX_ROWS)} filas.`);
  }
}

function textCell(value: string): CellObject | null {
  const text = neutralizeText(value);
  if (text.length > MAX_CELL_LENGTH) {
    throw new WorkbookLimitError(
      `Una celda admite como máximo ${String(MAX_CELL_LENGTH)} caracteres.`,
    );
  }
  if (text.length === 0) return null;
  // «@»: formato de texto, para que Excel no reinterprete la cadena como número o fecha.
  return { value: text, type: String, format: "@" };
}

function numberCell(value: number, kind: "hours" | "integer"): Cell {
  if (!Number.isFinite(value) || (kind === "integer" && !Number.isInteger(value))) {
    throw new WorkbookLimitError("Número no válido para la columna.");
  }
  return kind === "hours" ? { value, type: Number, format: HOURS_FORMAT } : { value, type: Number };
}

function dataCell(value: CellInput, column: ColumnInput): Cell {
  if (value === null) return null;
  if (column.kind === "text") {
    if (typeof value !== "string")
      throw new WorkbookLimitError("Se esperaba texto en una columna de texto.");
    return textCell(value);
  }
  if (typeof value !== "number")
    throw new WorkbookLimitError("Se esperaba un número en una columna numérica.");
  return numberCell(value, column.kind);
}

function sheetData(sheet: SheetInput): SheetData {
  const header = sheet.columns.map((column): Cell => {
    const cell = textCell(column.header);
    return cell === null ? null : { ...cell, fontWeight: "bold" };
  });
  const rows = sheet.rows.map((row) => {
    if (row.length !== sheet.columns.length) {
      throw new WorkbookLimitError("Una fila no tiene tantas celdas como columnas.");
    }
    return row.map((value, index) => dataCell(value, sheet.columns[index] as ColumnInput));
  });
  return [header, ...rows];
}

export async function writeWorkbook(workbook: WorkbookInput): Promise<Uint8Array> {
  if (workbook.sheets.length === 0 || workbook.sheets.length > MAX_SHEETS) {
    throw new WorkbookLimitError(`Un libro admite entre 1 y ${String(MAX_SHEETS)} hojas.`);
  }
  const sheets = workbook.sheets.map((sheet) => {
    checkSheetShape(sheet);
    return {
      sheet: sheet.name,
      data: sheetData(sheet),
      columns: sheet.columns.map((column) =>
        column.width === undefined ? {} : { width: column.width },
      ),
      stickyRowsCount: 1,
    };
  });
  const buffer = await writeXlsxFile(sheets).toBuffer();
  return new Uint8Array(buffer);
}
