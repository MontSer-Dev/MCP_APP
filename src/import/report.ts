// Informe de la importación (Parte 11, S3.6, S6 y S7 / V3). Recuentos por hoja y, por cada rechazo o aviso, su
// posición (hoja, fila, columna), un código estable y una frase en español sencillo. El informe NUNCA contiene
// valores de celdas (ni nombres ni textos): solo posiciones y códigos, para no filtrar datos reales a la
// consola, a los registros ni a un asistente. El responsable lo revisa antes de ejecutar de verdad (S6).
import { cleanCell } from "./cell.ts";
import {
  SHEETS,
  type ImportPlan,
  type RejectionCode,
  type SheetName,
  type WarningCode,
} from "./plan.ts";

export type ImportMode = "dry-run" | "applied";

// Procedencia: el lector real calcula la huella SHA-256 del fichero y cuenta las filas leídas.
export interface ReportSource {
  // Puede llegar con ruta; en el informe solo se conserva el nombre base.
  fileName: string;
  sha256: string;
  rowsRead: number;
  // En seco por defecto.
  mode?: ImportMode;
}

export interface SheetCounts {
  read: number;
  empty: number;
  // Filas válidas y nuevas (se crearían).
  valid: number;
  // Filas válidas que ya existían.
  skipped: number;
  // Filas rechazadas (una fila con varios problemas cuenta una vez).
  rejected: number;
  warnings: number;
}

export interface ReportIssue {
  kind: "rejected" | "warning";
  sheet: SheetName;
  row: number;
  column: string;
  code: RejectionCode | WarningCode;
  message: string;
}

export interface ImportReport {
  source: { fileName: string; sha256: string; rowsRead: number; mode: ImportMode };
  sheets: Record<SheetName, SheetCounts>;
  issues: ReportIssue[];
}

const MESSAGES: Record<RejectionCode | WarningCode, string> = {
  REQUIRED_MISSING: "Falta un dato obligatorio.",
  TOO_LONG: "El texto es demasiado largo.",
  INVALID_STATE: "El estado no es válido: debe ser abierto o cerrado.",
  DUPLICATE_IN_FILE: "Está repetido en el fichero: se conserva la primera fila.",
  PARENT_CLIENT_NOT_FOUND: "El cliente indicado no existe ni en el fichero ni en el catálogo.",
  FORMULA_AS_TEXT: "Empieza como una fórmula: se importa como texto, sin evaluarla.",
  INVISIBLE_CHARS: "Tenía caracteres invisibles: se han quitado del valor guardado.",
};

const SHEET_LABELS: Record<SheetName, string> = {
  clientes: "Clientes",
  subclientes: "Subclientes",
  proyectos: "Proyectos",
  bloques: "Bloques",
};

const SHA256 = /^[0-9a-f]{64}$/i;

// Solo el nombre base (nunca la ruta), sin caracteres invisibles.
function baseName(fileName: string): string {
  const last = fileName.split(/[\\/]/u).pop() ?? "";
  const name = cleanCell({ text: last, isFormula: false }).value;
  return name === "" ? "(sin nombre)" : name;
}

function countsFor(plan: ImportPlan, sheet: SheetName): SheetCounts {
  const created = {
    clientes: plan.create.clients.length,
    subclientes: plan.create.subclients.length,
    proyectos: plan.create.projects.length,
    bloques: plan.create.blocks.length,
  };
  return {
    read: plan.rowsRead[sheet],
    empty: plan.emptyRows[sheet],
    valid: created[sheet],
    skipped: plan.skipped.filter((item) => item.sheet === sheet).length,
    rejected: new Set(plan.rejected.filter((i) => i.sheet === sheet).map((i) => i.row)).size,
    warnings: plan.warnings.filter((i) => i.sheet === sheet).length,
  };
}

export function buildReport(plan: ImportPlan, source: ReportSource): ImportReport {
  if (!SHA256.test(source.sha256)) {
    throw new Error("La huella del fichero no es un SHA-256 válido.");
  }
  const issues: ReportIssue[] = [
    ...plan.rejected.map((i) => ({ ...i, kind: "rejected" as const, message: MESSAGES[i.code] })),
    ...plan.warnings.map((i) => ({ ...i, kind: "warning" as const, message: MESSAGES[i.code] })),
  ].sort(
    (a, b) =>
      SHEETS.indexOf(a.sheet) - SHEETS.indexOf(b.sheet) ||
      a.row - b.row ||
      (a.kind === b.kind ? 0 : a.kind === "rejected" ? -1 : 1),
  );

  return {
    source: {
      fileName: baseName(source.fileName),
      sha256: source.sha256.toLowerCase(),
      rowsRead: source.rowsRead,
      mode: source.mode ?? "dry-run",
    },
    sheets: {
      clientes: countsFor(plan, "clientes"),
      subclientes: countsFor(plan, "subclientes"),
      proyectos: countsFor(plan, "proyectos"),
      bloques: countsFor(plan, "bloques"),
    },
    issues,
  };
}

// Texto legible en español para que el responsable lo revise antes de ejecutar de verdad.
export function formatReport(report: ImportReport): string {
  const modeText = report.source.mode === "dry-run" ? "en seco" : "aplicado";
  const lines = [
    `Informe de importación (${modeText})`,
    `Fichero: ${report.source.fileName}`,
    `Huella SHA-256: ${report.source.sha256}`,
    `Filas leídas: ${String(report.source.rowsRead)}`,
    report.source.mode === "dry-run"
      ? "Modo: en seco (no se ha escrito nada)."
      : "Modo: aplicado (los cambios se han escrito).",
    "",
    "Resumen por hoja:",
  ];
  for (const sheet of SHEETS) {
    const c = report.sheets[sheet];
    lines.push(
      `${SHEET_LABELS[sheet]}: ${String(c.read)} leídas, ${String(c.empty)} vacías, ${String(c.valid)} válidas, ` +
        `${String(c.skipped)} omitidas, ${String(c.rejected)} rechazadas, ${String(c.warnings)} avisos`,
    );
  }
  lines.push("");
  if (report.issues.length === 0) {
    lines.push("Sin rechazos ni avisos.");
  } else {
    lines.push("Incidencias:");
    for (const i of report.issues) {
      const kind = i.kind === "rejected" ? "Rechazo" : "Aviso";
      lines.push(
        `${SHEET_LABELS[i.sheet]}, fila ${String(i.row)}, columna «${i.column}»: ${i.code}. ${kind}: ${i.message}`,
      );
    }
  }
  return `${lines.join("\n")}\n`;
}
