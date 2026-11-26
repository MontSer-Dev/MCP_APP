// Comando `importar-catalogos` (Parte 11, T8; S3.6 a S3.8, S4, S5 ciclo 4, S6, S7). Lógica del comando, SIN
// conexión propia: recibe el repositorio por inyección (las pruebas usan el de memoria; la composición real con
// PostgreSQL está en main.ts). Es un canal administrativo local, fuera del servidor MCP: no hay ruta ni
// herramienta de subida de ficheros.
//
// USO:
//   importar-catalogos <fichero.xlsx>
//       EJECUCIÓN EN SECO (por defecto): lee, planifica y escribe el informe legible por la salida estándar.
//       No escribe nada en ninguna base de datos; solo lee el catálogo existente para marcar lo ya importado.
//   importar-catalogos <fichero.xlsx> --aplicar --sha256 <huella>
//       Escribe de verdad, y SOLO si la huella es la SHA-256 que el comando calcula para ESE fichero (el informe
//       en seco la muestra: prueba de que se revisó el informe de ese fichero) y no hay filas rechazadas.
//   --permitir-rechazos
//       Con --aplicar, importa las filas válidas aunque haya rechazadas (que quedan fuera).
//
// CÓDIGOS DE SALIDA (`EXIT_CODES`): 0 correcto; 2 error de uso; 3 fichero no válido; 4 huella distinta;
// 5 rechazos sin permitir; 6 fallo interno (base de datos o error inesperado).
//
// Nunca se imprimen valores de celda, rutas completas ni credenciales: solo el nombre del fichero, posiciones,
// códigos y recuentos. El fichero de origen solo se LEE; no se guarda ni se copia en ningún sitio.
import { parseArgs } from "node:util";
import { type CatalogRepository } from "../domain/catalog/catalog-repository.ts";
import { applyPlan, readExistingCatalog, type ApplyResult } from "./apply.ts";
import { planImport } from "./plan.ts";
import { readWorkbook, WorkbookError, type ReadWorkbookOptions } from "./read-workbook.ts";
import { buildReport, formatReport } from "./report.ts";

export const EXIT_CODES = {
  ok: 0,
  usage: 2,
  invalidFile: 3,
  hashMismatch: 4,
  rejections: 5,
  failed: 6,
} as const;

export interface CliDeps {
  readonly repository: CatalogRepository;
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
  readonly readOptions?: ReadWorkbookOptions;
}

const USAGE = [
  "Uso: importar-catalogos <fichero.xlsx> [--aplicar --sha256 <huella>] [--permitir-rechazos]",
  "  Sin --aplicar solo se hace una ejecución en seco: se muestra el informe y no se escribe nada.",
  "  --aplicar escribe de verdad y exige --sha256 con la huella que muestra el informe en seco.",
  "  --permitir-rechazos importa las filas válidas aunque haya filas rechazadas.",
].join("\n");

const FORMULA_LIMIT =
  "Aviso: el lector solo ve el valor guardado de cada celda, no el texto de las fórmulas. " +
  "Solo se detectan (y se avisa de) las celdas cuyo valor empieza por = + - @, tabulador o retorno de carro.";

const SHA256 = /^[0-9a-f]{64}$/iu;

const NOT_CREATED_MESSAGES: Record<ApplyResult["notCreated"][number]["reason"], string> = {
  POSSIBLE_DUPLICATE: "Se parece a otro elemento existente: no se ha creado.",
  PARENT_NOT_AVAILABLE: "Su cliente no está disponible: no se ha creado.",
  NOT_ACCEPTED: "El catálogo no lo ha aceptado: no se ha creado.",
  STATE_NOT_SET: "Se ha creado pero no se ha podido dejar cerrado: queda abierto.",
};
const SHEET_LABELS = {
  clientes: "Clientes",
  subclientes: "Subclientes",
  proyectos: "Proyectos",
  bloques: "Bloques",
} as const;

function applySummary(result: ApplyResult): string {
  const c = result.created;
  const lines = [
    `Creados: ${String(c.clientes)} clientes, ${String(c.subclientes)} subclientes, ` +
      `${String(c.proyectos)} proyectos, ${String(c.bloques)} bloques`,
  ];
  if (result.notCreated.length > 0) {
    lines.push(`No creados: ${String(result.notCreated.length)}`);
    for (const item of result.notCreated) {
      lines.push(
        `${SHEET_LABELS[item.sheet]}, fila ${String(item.row)}: ${item.reason}. ${NOT_CREATED_MESSAGES[item.reason]}`,
      );
    }
  }
  return `${lines.join("\n")}\n`;
}

export async function runImportCli(argv: readonly string[], deps: CliDeps): Promise<number> {
  const { out, err } = deps;
  const usage = (message: string): number => {
    err(`${message}\n${USAGE}\n`);
    return EXIT_CODES.usage;
  };

  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      strict: true,
      options: {
        aplicar: { type: "boolean" },
        sha256: { type: "string" },
        "permitir-rechazos": { type: "boolean" },
        ayuda: { type: "boolean", short: "h" },
      },
    });
  } catch {
    return usage("Los argumentos no son válidos.");
  }
  const { values, positionals } = parsed;
  if (values.ayuda === true) {
    out(`${USAGE}\n`);
    return EXIT_CODES.ok;
  }
  const [file, ...extra] = positionals;
  if (file === undefined || extra.length > 0) return usage("Indica un único fichero .xlsx.");
  const apply = values.aplicar === true;
  const allowRejections = values["permitir-rechazos"] === true;
  const expectedHash = values.sha256;
  if (!apply && (expectedHash !== undefined || allowRejections)) {
    return usage("--sha256 y --permitir-rechazos solo se usan con --aplicar.");
  }
  if (apply) {
    if (expectedHash === undefined) {
      return usage(
        "Para aplicar hace falta --sha256 con la huella que muestra el informe en seco.",
      );
    }
    if (!SHA256.test(expectedHash)) return usage("La huella de --sha256 no es un SHA-256 válido.");
  }

  let read;
  try {
    read = await readWorkbook(file, deps.readOptions);
  } catch (error) {
    if (error instanceof WorkbookError) {
      err(`El fichero no es válido: ${error.message}\n`);
      return EXIT_CODES.invalidFile;
    }
    err("El fichero no es válido.\n");
    return EXIT_CODES.invalidFile;
  }

  // La huella se comprueba ANTES de tocar la base de datos.
  if (apply && expectedHash?.toLowerCase() !== read.sha256) {
    err(
      "La huella no coincide con la de este fichero: no se ha escrito nada. " +
        "Revisa el informe en seco de este fichero y copia su huella.\n",
    );
    return EXIT_CODES.hashMismatch;
  }

  try {
    const existing = await readExistingCatalog(deps.repository);
    const plan = planImport(read.workbook, existing);
    const source = { fileName: read.fileName, sha256: read.sha256, rowsRead: read.rowsRead };

    if (!apply) {
      out(formatReport(buildReport(plan, { ...source, mode: "dry-run" })));
      out(`${FORMULA_LIMIT}\n`);
      out(
        "Para aplicarlo de verdad, repite el comando con --aplicar --sha256 <huella del informe>.\n",
      );
      return EXIT_CODES.ok;
    }

    if (plan.rejected.length > 0 && !allowRejections) {
      out(formatReport(buildReport(plan, { ...source, mode: "dry-run" })));
      err(
        "Hay filas rechazadas: no se ha escrito nada. Corrige el fichero o repite con --permitir-rechazos.\n",
      );
      return EXIT_CODES.rejections;
    }

    const result = await applyPlan(plan, deps.repository);
    out(formatReport(buildReport(plan, { ...source, mode: "applied" })));
    out(applySummary(result));
    out(`${FORMULA_LIMIT}\n`);
    return EXIT_CODES.ok;
  } catch {
    // Sin detalle (podría llevar datos de la conexión): la importación es idempotente y se puede repetir.
    err(
      "La importación se ha interrumpido por un error interno. Puedes repetirla: no duplica lo ya creado.\n",
    );
    return EXIT_CODES.failed;
  }
}
