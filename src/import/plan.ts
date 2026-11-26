// Núcleo puro de la importación (Parte 11, S3.7 y S3.8, S4, S5 ciclo 4): recibe datos YA leídos del Excel (sin
// biblioteca, sin ficheros, sin base de datos, sin red) y devuelve un plan: qué se crearía, qué ya existe y se
// omite, qué se rechaza y qué avisos hay. Toda celda es DATO NO FIABLE (ver cell.ts). Quien lea el .xlsx y quien
// escriba en PostgreSQL se apoyan en estos contratos.
import { normalizeName } from "../domain/normalize.ts";
import { cleanCell, type CellNote, type RawCell } from "./cell.ts";

export type SheetName = "clientes" | "subclientes" | "proyectos" | "bloques";
export const SHEETS: readonly SheetName[] = ["clientes", "subclientes", "proyectos", "bloques"];

// Una fila de una hoja. `rowNumber` es el número de fila como en Excel (la cabecera es la 1, los datos
// empiezan en la 2): el lector debe entregar también las filas vacías o poner aquí el número real.
export interface SheetRow {
  rowNumber: number;
  // Columna (nombre de la cabecera) → celda.
  cells: Readonly<Record<string, RawCell>>;
}

export type Workbook = Record<SheetName, readonly SheetRow[]>;

// Nombres de las columnas de cada hoja; la estructura real del Excel aún no se conoce, así que se configuran.
export interface ColumnMap {
  clientes: { name: string };
  subclientes: { client: string; name: string };
  proyectos: { name: string; client: string; state: string };
  bloques: { department: string; name: string };
}

export type ColumnOverrides = { [K in keyof ColumnMap]?: Partial<ColumnMap[K]> };

export const DEFAULT_COLUMNS: ColumnMap = {
  clientes: { name: "Nombre" },
  subclientes: { client: "Cliente", name: "Nombre" },
  proyectos: { name: "Nombre", client: "Cliente", state: "Estado" },
  bloques: { department: "Departamento", name: "Nombre" },
};

// Lo que ya existe en el catálogo. Los nombres pueden venir en cualquier forma: se comparan normalizados.
export interface ExistingCatalog {
  clients: readonly string[];
  subclients: readonly { client: string; name: string }[];
  projects: readonly string[];
  blocks: readonly { department: string; name: string }[];
}

export const EMPTY_CATALOG: ExistingCatalog = {
  clients: [],
  subclients: [],
  projects: [],
  blocks: [],
};

export const MAX_NAME_LENGTH = 120;
export const MAX_DEPARTMENT_LENGTH = 80;

export type ProjectState = "abierto" | "cerrado";

export type RejectionCode =
  | "REQUIRED_MISSING"
  | "TOO_LONG"
  | "INVALID_STATE"
  | "DUPLICATE_IN_FILE"
  | "PARENT_CLIENT_NOT_FOUND";
export type WarningCode = CellNote;

// Una posición y un motivo. NUNCA lleva el valor de la celda.
export interface RowIssue<Code extends string = RejectionCode | WarningCode> {
  sheet: SheetName;
  row: number;
  column: string;
  code: Code;
}

export interface PlannedClient {
  row: number;
  name: string;
}
export interface PlannedSubclient {
  row: number;
  client: string;
  name: string;
}
export interface PlannedProject {
  row: number;
  name: string;
  client: string | null;
  state: ProjectState;
}
export interface PlannedBlock {
  row: number;
  department: string;
  name: string;
}

export interface ImportPlan {
  create: {
    clients: PlannedClient[];
    subclients: PlannedSubclient[];
    projects: PlannedProject[];
    blocks: PlannedBlock[];
  };
  // Filas válidas que ya existen: se omiten sin error.
  skipped: { sheet: SheetName; row: number }[];
  // Un registro por columna con problema (una fila puede tener varios).
  rejected: RowIssue<RejectionCode>[];
  warnings: RowIssue<WarningCode>[];
  emptyRows: Record<SheetName, number>;
  rowsRead: Record<SheetName, number>;
}

function perSheet(value: number): Record<SheetName, number> {
  return { clientes: value, subclientes: value, proyectos: value, bloques: value };
}

function keyOf(...parts: string[]): string {
  return JSON.stringify(parts.map(normalizeName));
}

function mergeColumns(overrides: ColumnOverrides): ColumnMap {
  return {
    clientes: { ...DEFAULT_COLUMNS.clientes, ...overrides.clientes },
    subclientes: { ...DEFAULT_COLUMNS.subclientes, ...overrides.subclientes },
    proyectos: { ...DEFAULT_COLUMNS.proyectos, ...overrides.proyectos },
    bloques: { ...DEFAULT_COLUMNS.bloques, ...overrides.bloques },
  };
}

// Devuelve el catálogo resultante de aplicar un plan: sirve para comprobar la idempotencia (la segunda
// ejecución con este catálogo no crea nada) y para que el comando real no tenga que rehacer la lógica.
export function catalogWithPlan(existing: ExistingCatalog, plan: ImportPlan): ExistingCatalog {
  return {
    clients: [...existing.clients, ...plan.create.clients.map((c) => c.name)],
    subclients: [
      ...existing.subclients,
      ...plan.create.subclients.map((s) => ({ client: s.client, name: s.name })),
    ],
    projects: [...existing.projects, ...plan.create.projects.map((p) => p.name)],
    blocks: [
      ...existing.blocks,
      ...plan.create.blocks.map((b) => ({ department: b.department, name: b.name })),
    ],
  };
}

interface ParsedRow<K extends string> {
  row: number;
  values: Record<K, string>;
}

export function planImport(
  workbook: Workbook,
  existing: ExistingCatalog = EMPTY_CATALOG,
  overrides: ColumnOverrides = {},
): ImportPlan {
  const columns = mergeColumns(overrides);
  const plan: ImportPlan = {
    create: { clients: [], subclients: [], projects: [], blocks: [] },
    skipped: [],
    rejected: [],
    warnings: [],
    emptyRows: perSheet(0),
    rowsRead: {
      clientes: workbook.clientes.length,
      subclientes: workbook.subclientes.length,
      proyectos: workbook.proyectos.length,
      bloques: workbook.bloques.length,
    },
  };

  // Claves ya conocidas (existentes) y ya vistas en el fichero, por hoja.
  const known = {
    clientes: new Set(existing.clients.map((name) => keyOf(name))),
    subclientes: new Set(existing.subclients.map((s) => keyOf(s.client, s.name))),
    proyectos: new Set(existing.projects.map((name) => keyOf(name))),
    bloques: new Set(existing.blocks.map((b) => keyOf(b.department, b.name))),
  };
  const seen: Record<SheetName, Set<string>> = {
    clientes: new Set(),
    subclientes: new Set(),
    proyectos: new Set(),
    bloques: new Set(),
  };
  // Clientes que un subcliente o proyecto puede nombrar: los existentes y los válidos del fichero.
  const clientKeys = new Set(known.clientes);

  // Lee una fila: limpia sus celdas y anota los avisos de las columnas que se importan. Devuelve null si la
  // fila está vacía (se ignora, sin avisos ni rechazos).
  function parse<K extends string>(
    sheet: SheetName,
    sheetRow: SheetRow,
    map: Record<K, string>,
  ): ParsedRow<K> | null {
    const cleaned = new Map<string, ReturnType<typeof cleanCell>>();
    let empty = true;
    for (const [header, cell] of Object.entries(sheetRow.cells)) {
      const clean = cleanCell(cell);
      if (clean.value !== "" || cell.isFormula) empty = false;
      const key = normalizeName(header);
      if (!cleaned.has(key)) cleaned.set(key, clean);
    }
    if (empty) {
      plan.emptyRows[sheet] += 1;
      return null;
    }
    const values = {} as Record<K, string>;
    for (const [field, header] of Object.entries<string>(map)) {
      const clean = cleaned.get(normalizeName(header)) ?? { value: "", notes: [] };
      values[field as K] = clean.value;
      for (const code of clean.notes) {
        plan.warnings.push({ sheet, row: sheetRow.rowNumber, column: header, code });
      }
    }
    return { row: sheetRow.rowNumber, values };
  }

  function reject(sheet: SheetName, row: number, column: string, code: RejectionCode): void {
    plan.rejected.push({ sheet, row, column, code });
  }

  // Campo obligatorio con longitud máxima; devuelve si es válido.
  function checkText(
    sheet: SheetName,
    row: number,
    column: string,
    value: string,
    max: number,
  ): boolean {
    if (value === "") {
      reject(sheet, row, column, "REQUIRED_MISSING");
      return false;
    }
    // Unidades de UTF-16, como el dominio (`validText` en entities.ts): si se contaran puntos de código, la
    // ejecución en seco daría por válida una fila que el servicio rechaza al aplicar.
    if (value.length > max) {
      reject(sheet, row, column, "TOO_LONG");
      return false;
    }
    return true;
  }

  // Decide qué pasa con una fila válida: duplicada en el fichero (se rechaza), ya existente (se omite) o nueva.
  function place(
    sheet: SheetName,
    row: number,
    column: string,
    key: string,
  ): "create" | "skip" | null {
    if (seen[sheet].has(key)) {
      reject(sheet, row, column, "DUPLICATE_IN_FILE");
      return null;
    }
    seen[sheet].add(key);
    if (known[sheet].has(key)) {
      plan.skipped.push({ sheet, row });
      return "skip";
    }
    return "create";
  }

  for (const sheetRow of workbook.clientes) {
    const parsed = parse("clientes", sheetRow, columns.clientes);
    if (!parsed) continue;
    const { row, values } = parsed;
    if (!checkText("clientes", row, columns.clientes.name, values.name, MAX_NAME_LENGTH)) continue;
    const key = keyOf(values.name);
    const outcome = place("clientes", row, columns.clientes.name, key);
    if (!outcome) continue;
    clientKeys.add(key);
    if (outcome === "create") plan.create.clients.push({ row, name: values.name });
  }

  for (const sheetRow of workbook.subclientes) {
    const parsed = parse("subclientes", sheetRow, columns.subclientes);
    if (!parsed) continue;
    const { row, values } = parsed;
    const cols = columns.subclientes;
    const clientOk = values.client !== "";
    if (!clientOk) reject("subclientes", row, cols.client, "REQUIRED_MISSING");
    const nameOk = checkText("subclientes", row, cols.name, values.name, MAX_NAME_LENGTH);
    if (clientOk && !clientKeys.has(keyOf(values.client))) {
      reject("subclientes", row, cols.client, "PARENT_CLIENT_NOT_FOUND");
      continue;
    }
    if (!clientOk || !nameOk) continue;
    const outcome = place("subclientes", row, cols.name, keyOf(values.client, values.name));
    if (outcome === "create") {
      plan.create.subclients.push({ row, client: values.client, name: values.name });
    }
  }

  for (const sheetRow of workbook.proyectos) {
    const parsed = parse("proyectos", sheetRow, columns.proyectos);
    if (!parsed) continue;
    const { row, values } = parsed;
    const cols = columns.proyectos;
    let valid = checkText("proyectos", row, cols.name, values.name, MAX_NAME_LENGTH);
    const stateKey = normalizeName(values.state);
    const state = stateKey === "" ? "abierto" : stateKey;
    if (state !== "abierto" && state !== "cerrado") {
      reject("proyectos", row, cols.state, "INVALID_STATE");
      valid = false;
    }
    if (values.client !== "" && !clientKeys.has(keyOf(values.client))) {
      reject("proyectos", row, cols.client, "PARENT_CLIENT_NOT_FOUND");
      valid = false;
    }
    if (!valid || (state !== "abierto" && state !== "cerrado")) continue;
    const outcome = place("proyectos", row, cols.name, keyOf(values.name));
    if (outcome === "create") {
      plan.create.projects.push({
        row,
        name: values.name,
        client: values.client === "" ? null : values.client,
        state,
      });
    }
  }

  for (const sheetRow of workbook.bloques) {
    const parsed = parse("bloques", sheetRow, columns.bloques);
    if (!parsed) continue;
    const { row, values } = parsed;
    const cols = columns.bloques;
    const deptOk = checkText(
      "bloques",
      row,
      cols.department,
      values.department,
      MAX_DEPARTMENT_LENGTH,
    );
    const nameOk = checkText("bloques", row, cols.name, values.name, MAX_NAME_LENGTH);
    if (!deptOk || !nameOk) continue;
    const outcome = place("bloques", row, cols.name, keyOf(values.department, values.name));
    if (outcome === "create") {
      plan.create.blocks.push({ row, department: values.department, name: values.name });
    }
  }

  return plan;
}
