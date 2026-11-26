// Lector del .xlsx (Parte 11, T8; S3.8, S4, S7; condiciones de uso de `read-excel-file` 9.3.15, L4). Convierte el
// fichero al `Workbook` del plan (plan.ts). Se ejecuta en un comando local, fuera del servidor MCP: aquí no hay
// ninguna ruta ni herramienta de subida de ficheros.
//
// CONDICIONES (L4), todas cumplidas ANTES de dar nada por bueno:
//   - tamaño: se comprueba con `stat` ANTES de leer el fichero (tope `MAX_FILE_BYTES`, 5 MB) y de parsearlo;
//   - tipo: solo la extensión `.xlsx` (no `.xlsm`, `.xls` ni otras) y los primeros bytes `PK` (zip);
//   - topes de filas (`MAX_ROWS_PER_SHEET`) y de columnas (`MAX_COLUMNS`) tras leer, por cada hoja usada;
//   - TODA celda se convierte a texto: números como se escribieron (sin pasar por coma flotante), booleanos
//     como `true`/`false` y fechas en ISO 8601 UTC. Nunca se evalúa nada;
//   - SHA-256 del contenido y número de filas leídas, para el informe; el buffer se descarta y el fichero de
//     origen NUNCA se escribe, copia ni guarda en ningún sitio (este módulo solo lee).
//
// LÍMITE CONOCIDO: la biblioteca NO expone el texto de las fórmulas, solo el valor que dejó guardado el editor,
// así que `isFormula` es siempre `false` desde este lector. Las fórmulas cuyo VALOR empieza por `= + - @`, tab o
// retorno de carro las detecta `cleanCell`; una fórmula cuyo valor guardado es un texto normal no se puede
// distinguir. Tampoco hay defensa documentada contra ZIP bombs aparte del tope de tamaño del fichero.
//
// Los errores son `WorkbookError` con un código estable y un mensaje genérico en español: nunca llevan la ruta,
// los textos de la biblioteca ni valores de celdas.
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { basename, extname } from "node:path";
import readXlsxFile from "read-excel-file/node";
import { normalizeName } from "../domain/normalize.ts";
import { SHEETS, type SheetName, type SheetRow, type Workbook } from "./plan.ts";

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
// Por hoja, sin contar la cabecera.
export const MAX_ROWS_PER_SHEET = 20_000;
export const MAX_COLUMNS = 50;

export const DEFAULT_SHEET_NAMES: Readonly<Record<SheetName, string>> = {
  clientes: "Clientes",
  subclientes: "Subclientes",
  proyectos: "Proyectos",
  bloques: "Bloques",
};

export interface ReadWorkbookOptions {
  readonly maxFileBytes?: number;
  readonly maxRows?: number;
  readonly maxColumns?: number;
  readonly sheetNames?: Partial<Record<SheetName, string>>;
}

export interface WorkbookRead {
  readonly workbook: Workbook;
  // Huella SHA-256 (hexadecimal en minúsculas) del contenido del fichero.
  readonly sha256: string;
  // Filas de datos de las cuatro hojas (sin cabeceras): procedencia para el informe.
  readonly rowsRead: number;
  // Solo el nombre base: nunca la ruta.
  readonly fileName: string;
}

export type WorkbookErrorCode =
  | "EXTENSION_NOT_ALLOWED"
  | "FILE_UNREADABLE"
  | "FILE_TOO_LARGE"
  | "NOT_XLSX"
  | "INVALID_WORKBOOK"
  | "SHEET_MISSING"
  | "TOO_MANY_ROWS"
  | "TOO_MANY_COLUMNS";

export class WorkbookError extends Error {
  readonly code: WorkbookErrorCode;

  constructor(code: WorkbookErrorCode, message: string) {
    super(message);
    this.name = "WorkbookError";
    this.code = code;
  }
}

const ZIP_SIGNATURE = Buffer.from("PK", "latin1");

// Texto de una celda: los valores de la biblioteca (texto, número, booleano, fecha) pasan siempre por aquí.
function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  // Cualquier otro tipo inesperado no se interpreta: queda vacío.
  return "";
}

type RawSheet = readonly (readonly unknown[])[];

function toSheetRows(
  data: RawSheet,
  sheetLabel: string,
  maxRows: number,
  maxColumns: number,
): SheetRow[] {
  const [header, ...body] = data;
  if (body.length > maxRows) {
    throw new WorkbookError("TOO_MANY_ROWS", `La hoja «${sheetLabel}» tiene demasiadas filas.`);
  }
  const width = data.reduce((max, row) => Math.max(max, row.length), 0);
  if (width > maxColumns) {
    throw new WorkbookError(
      "TOO_MANY_COLUMNS",
      `La hoja «${sheetLabel}» tiene demasiadas columnas.`,
    );
  }
  if (header === undefined) return [];
  const names = header.map((value) => cellText(value).trim());
  return body.map((row, index) => {
    const cells: Record<string, { text: string; isFormula: false }> = {};
    names.forEach((name, column) => {
      // Una columna sin cabecera no se importa; si una cabecera se repite, vale la primera.
      if (name === "" || Object.hasOwn(cells, name)) return;
      cells[name] = { text: cellText(row[column]), isFormula: false };
    });
    // La cabecera es la fila 1 de Excel, así que los datos empiezan en la 2.
    return { rowNumber: index + 2, cells };
  });
}

export async function readWorkbook(
  filePath: string,
  options: ReadWorkbookOptions = {},
): Promise<WorkbookRead> {
  const maxFileBytes = options.maxFileBytes ?? MAX_FILE_BYTES;
  const maxRows = options.maxRows ?? MAX_ROWS_PER_SHEET;
  const maxColumns = options.maxColumns ?? MAX_COLUMNS;
  const names = { ...DEFAULT_SHEET_NAMES, ...options.sheetNames };

  if (extname(filePath).toLowerCase() !== ".xlsx") {
    throw new WorkbookError(
      "EXTENSION_NOT_ALLOWED",
      "Solo se admiten ficheros con la extensión .xlsx.",
    );
  }

  // El tamaño se comprueba antes de leer el contenido a memoria.
  let size: number;
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error("not a file");
    size = info.size;
  } catch {
    throw new WorkbookError("FILE_UNREADABLE", "No se ha podido leer el fichero.");
  }
  if (size > maxFileBytes) {
    throw new WorkbookError("FILE_TOO_LARGE", "El fichero es demasiado grande.");
  }

  let content: Buffer;
  try {
    content = await readFile(filePath);
  } catch {
    throw new WorkbookError("FILE_UNREADABLE", "No se ha podido leer el fichero.");
  }
  // El fichero pudo crecer entre `stat` y la lectura.
  if (content.length > maxFileBytes) {
    throw new WorkbookError("FILE_TOO_LARGE", "El fichero es demasiado grande.");
  }
  if (content.length < ZIP_SIGNATURE.length || !content.subarray(0, 2).equals(ZIP_SIGNATURE)) {
    throw new WorkbookError("NOT_XLSX", "El fichero no es un libro .xlsx válido.");
  }
  const sha256 = createHash("sha256").update(content).digest("hex");

  let sheets: readonly { sheet: string; data: RawSheet }[];
  try {
    // Los números se dejan como texto exacto (sin pasar por coma flotante).
    sheets = await readXlsxFile(content, { parseNumber: (text: string) => text });
  } catch {
    throw new WorkbookError("INVALID_WORKBOOK", "El fichero no es un libro .xlsx válido.");
  }

  const rows = {} as Record<SheetName, SheetRow[]>;
  let rowsRead = 0;
  for (const key of SHEETS) {
    const wanted = normalizeName(names[key]);
    const found = sheets.find((candidate) => normalizeName(candidate.sheet) === wanted);
    if (found === undefined) {
      throw new WorkbookError("SHEET_MISSING", `Falta la hoja «${names[key]}».`);
    }
    rows[key] = toSheetRows(found.data, names[key], maxRows, maxColumns);
    rowsRead += rows[key].length;
  }
  // El buffer no se guarda en ninguna parte: sale del ámbito y lo recoge el recolector de basura.
  return { workbook: rows, sha256, rowsRead, fileName: basename(filePath) };
}
