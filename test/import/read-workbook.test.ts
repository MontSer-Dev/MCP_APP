// Lector del .xlsx (Parte 11, T8; S3.8, S4, S7; condiciones de uso de la biblioteca, L4). Todos los libros son
// SINTÉTICOS, fabricados con test/import/xlsx-builder.ts: nunca el Excel real. Cada prueba cubre una regla.
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  MAX_COLUMNS,
  MAX_FILE_BYTES,
  MAX_ROWS_PER_SHEET,
  WorkbookError,
  readWorkbook,
} from "../../src/import/read-workbook.ts";
import { buildXlsx, type BuilderSheet } from "./xlsx-builder.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function write(name: string, content: Buffer): string {
  const dir = mkdtempSync(join(tmpdir(), "importacion-prueba-"));
  dirs.push(dir);
  const file = join(dir, name);
  writeFileSync(file, content);
  return file;
}

const SHEETS: BuilderSheet[] = [
  { name: "Clientes", rows: [["Nombre"], ["Cliente Ejemplo Alfa"], ["Cliente Ejemplo Beta"]] },
  {
    name: "Subclientes",
    rows: [
      ["Cliente", "Nombre"],
      ["Cliente Ejemplo Alfa", "Subcliente Ejemplo Uno"],
    ],
  },
  {
    name: "Proyectos",
    rows: [
      ["Nombre", "Cliente", "Estado"],
      ["Proyecto Ejemplo Uno", null, "abierto"],
    ],
  },
  {
    name: "Bloques",
    rows: [
      ["Departamento", "Nombre"],
      ["Departamento Ejemplo", "Bloque Ejemplo Uno"],
    ],
  },
];

async function failureOf(promise: Promise<unknown>): Promise<WorkbookError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof WorkbookError) return error;
    throw error;
  }
  throw new Error("Se esperaba un WorkbookError y no hubo error.");
}

describe("readWorkbook: lectura correcta", () => {
  it("convierte las cuatro hojas al formato del plan, con la fila como en Excel y las cabeceras como columnas", async () => {
    const result = await readWorkbook(write("catalogos.xlsx", buildXlsx(SHEETS)));
    expect(result.workbook.clientes).toEqual([
      { rowNumber: 2, cells: { Nombre: { text: "Cliente Ejemplo Alfa", isFormula: false } } },
      { rowNumber: 3, cells: { Nombre: { text: "Cliente Ejemplo Beta", isFormula: false } } },
    ]);
    expect(result.workbook.subclientes[0]?.cells).toEqual({
      Cliente: { text: "Cliente Ejemplo Alfa", isFormula: false },
      Nombre: { text: "Subcliente Ejemplo Uno", isFormula: false },
    });
    expect(result.workbook.proyectos[0]?.cells["Cliente"]).toEqual({ text: "", isFormula: false });
    expect(result.workbook.bloques).toHaveLength(1);
  });

  it("funciona igual con cadenas en línea y sin comprimir", async () => {
    const buffer = buildXlsx(SHEETS, { sharedStrings: false, compress: false });
    const result = await readWorkbook(write("catalogos.xlsx", buffer));
    expect(result.workbook.clientes[1]?.cells["Nombre"]?.text).toBe("Cliente Ejemplo Beta");
  });

  it("calcula el SHA-256 del contenido y cuenta las filas leídas (sin la cabecera)", async () => {
    const buffer = buildXlsx(SHEETS);
    const result = await readWorkbook(write("catalogos.xlsx", buffer));
    expect(result.sha256).toBe(createHash("sha256").update(buffer).digest("hex"));
    expect(result.rowsRead).toBe(5);
    expect(result.fileName).toBe("catalogos.xlsx");
  });

  it("ignora las demás hojas y no depende de mayúsculas ni acentos en el nombre de la hoja", async () => {
    const buffer = buildXlsx([
      { name: "Notas", rows: [["Nada"], ["=1+1"]] },
      ...SHEETS.map((sheet) => ({ ...sheet, name: sheet.name.toUpperCase() })),
    ]);
    const result = await readWorkbook(write("catalogos.xlsx", buffer));
    expect(result.workbook.clientes).toHaveLength(2);
    expect(result.rowsRead).toBe(5);
  });

  it("acepta nombres de hoja configurables", async () => {
    const buffer = buildXlsx(SHEETS.map((s, i) => ({ ...s, name: `Hoja ${String(i)}` })));
    const result = await readWorkbook(write("catalogos.xlsx", buffer), {
      sheetNames: {
        clientes: "Hoja 0",
        subclientes: "Hoja 1",
        proyectos: "Hoja 2",
        bloques: "Hoja 3",
      },
    });
    expect(result.workbook.bloques).toHaveLength(1);
  });

  it("una hoja que falta es un error claro que dice cuál", async () => {
    const buffer = buildXlsx(SHEETS.filter((sheet) => sheet.name !== "Bloques"));
    const error = await failureOf(readWorkbook(write("catalogos.xlsx", buffer)));
    expect(error.code).toBe("SHEET_MISSING");
    expect(error.message).toContain("Bloques");
  });
});

describe("readWorkbook: tratamiento de celdas como datos no fiables (S3.8, S7)", () => {
  const sheets = (clientRows: BuilderSheet["rows"]): BuilderSheet[] => [
    { name: "Clientes", rows: clientRows },
    ...SHEETS.slice(1),
  ];

  it("una fórmula se lee como su valor guardado, en texto, y nunca se marca como fórmula ni se evalúa", async () => {
    const buffer = buildXlsx(
      sheets([
        ["Nombre"],
        [{ formula: 'HYPERLINK("http://x.invalid")&1+1', cached: "Cliente Calculado" }],
      ]),
    );
    const result = await readWorkbook(write("catalogos.xlsx", buffer));
    expect(result.workbook.clientes[0]?.cells["Nombre"]).toEqual({
      text: "Cliente Calculado",
      isFormula: false,
    });
  });

  it("un texto que empieza por = se conserva tal cual, como texto", async () => {
    const result = await readWorkbook(
      write("catalogos.xlsx", buildXlsx(sheets([["Nombre"], ["=2+2"], ["+cmd|x"], ["@suma"]]))),
    );
    const texts = result.workbook.clientes.map((row) => row.cells["Nombre"]?.text);
    expect(texts).toEqual(["=2+2", "+cmd|x", "@suma"]);
  });

  it("los caracteres invisibles llegan intactos al núcleo, que los quita con aviso", async () => {
    const withInvisible = "Cliente​ Invisible‮";
    const result = await readWorkbook(
      write("catalogos.xlsx", buildXlsx(sheets([["Nombre"], [withInvisible]]))),
    );
    expect(result.workbook.clientes[0]?.cells["Nombre"]?.text).toBe(withInvisible);
  });

  it("números, booleanos y fechas se convierten a texto de forma controlada", async () => {
    const buffer = buildXlsx(
      sheets([
        ["Nombre", "Otro", "Otro2", "Otro3"],
        [12345, true, { date: new Date(Date.UTC(2026, 0, 31)) }, 0.1],
      ]),
    );
    const cells = (await readWorkbook(write("catalogos.xlsx", buffer))).workbook.clientes[0]?.cells;
    expect(cells?.["Nombre"]?.text).toBe("12345");
    expect(cells?.["Otro"]?.text).toBe("true");
    expect(cells?.["Otro2"]?.text).toBe("2026-01-31T00:00:00.000Z");
    expect(cells?.["Otro3"]?.text).toBe("0.1");
    for (const cell of Object.values(cells ?? {})) {
      expect(typeof cell.text).toBe("string");
      expect(cell.isFormula).toBe(false);
    }
  });

  it("entrega las filas vacías con su número real de fila, para que el núcleo las cuente", async () => {
    const result = await readWorkbook(
      write(
        "catalogos.xlsx",
        buildXlsx(sheets([["Nombre"], ["Cliente Ejemplo Alfa"], [], ["Cliente Ejemplo Gamma"]])),
      ),
    );
    expect(result.workbook.clientes.map((row) => row.rowNumber)).toEqual([2, 3, 4]);
    expect(result.workbook.clientes[1]?.cells).toEqual({ Nombre: { text: "", isFormula: false } });
  });

  it("una fila con texto largo se entrega entera (el núcleo la rechaza por longitud)", async () => {
    const long = "x".repeat(5000);
    const result = await readWorkbook(
      write("catalogos.xlsx", buildXlsx(sheets([["Nombre"], [long]]))),
    );
    expect(result.workbook.clientes[0]?.cells["Nombre"]?.text).toHaveLength(5000);
  });
});

describe("readWorkbook: condiciones de uso de la biblioteca (L4)", () => {
  it.each([".xlsm", ".xls", ".csv", ".XLSM"])(
    "rechaza la extensión %s aunque el contenido sea un .xlsx válido",
    async (extension) => {
      const error = await failureOf(
        readWorkbook(write(`catalogos${extension}`, buildXlsx(SHEETS))),
      );
      expect(error.code).toBe("EXTENSION_NOT_ALLOWED");
    },
  );

  it("rechaza un fichero sin extensión", async () => {
    const error = await failureOf(readWorkbook(write("catalogos", buildXlsx(SHEETS))));
    expect(error.code).toBe("EXTENSION_NOT_ALLOWED");
  });

  it("acepta la extensión .xlsx en mayúsculas", async () => {
    const result = await readWorkbook(write("CATALOGOS.XLSX", buildXlsx(SHEETS)));
    expect(result.rowsRead).toBe(5);
  });

  it("rechaza un falso .xlsx sin la cabecera PK", async () => {
    const error = await failureOf(
      readWorkbook(write("catalogos.xlsx", Buffer.from("Esto no es un libro de Excel"))),
    );
    expect(error.code).toBe("NOT_XLSX");
  });

  it("rechaza un fichero .xls antiguo renombrado a .xlsx (cabecera OLE2)", async () => {
    const ole2 = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
    const error = await failureOf(readWorkbook(write("catalogos.xlsx", ole2)));
    expect(error.code).toBe("NOT_XLSX");
  });

  it("rechaza por tamaño un fichero por encima del tope por defecto (5 MB), sin parsearlo", async () => {
    expect(MAX_FILE_BYTES).toBe(5 * 1024 * 1024);
    const big = Buffer.alloc(MAX_FILE_BYTES + 1);
    big.write("PK", 0, "latin1");
    const error = await failureOf(readWorkbook(write("catalogos.xlsx", big)));
    expect(error.code).toBe("FILE_TOO_LARGE");
  });

  it("el tope de tamaño se puede configurar", async () => {
    const buffer = buildXlsx(SHEETS);
    const error = await failureOf(
      readWorkbook(write("catalogos.xlsx", buffer), { maxFileBytes: buffer.length - 1 }),
    );
    expect(error.code).toBe("FILE_TOO_LARGE");
    const ok = await readWorkbook(write("catalogos.xlsx", buffer), { maxFileBytes: buffer.length });
    expect(ok.rowsRead).toBe(5);
  });

  it("tiene topes de filas y de columnas por defecto", () => {
    expect(MAX_ROWS_PER_SHEET).toBeGreaterThan(0);
    expect(MAX_COLUMNS).toBeGreaterThan(0);
  });

  it("rechaza una hoja con demasiadas filas", async () => {
    const rows = [
      ["Nombre"],
      ...Array.from({ length: 6 }, (_v, i) => [`Cliente Ejemplo ${String(i)}`]),
    ];
    const buffer = buildXlsx([{ name: "Clientes", rows }, ...SHEETS.slice(1)]);
    const error = await failureOf(readWorkbook(write("catalogos.xlsx", buffer), { maxRows: 5 }));
    expect(error.code).toBe("TOO_MANY_ROWS");
    const ok = await readWorkbook(write("catalogos.xlsx", buffer), { maxRows: 6 });
    expect(ok.workbook.clientes).toHaveLength(6);
  });

  it("rechaza una hoja con demasiadas columnas", async () => {
    const header = Array.from({ length: 4 }, (_v, i) => `Columna ${String(i)}`);
    const buffer = buildXlsx([{ name: "Clientes", rows: [header] }, ...SHEETS.slice(1)]);
    const error = await failureOf(readWorkbook(write("catalogos.xlsx", buffer), { maxColumns: 3 }));
    expect(error.code).toBe("TOO_MANY_COLUMNS");
  });

  it("un fichero que no existe da un error controlado sin la ruta", async () => {
    const dir = mkdtempSync(join(tmpdir(), "importacion-prueba-"));
    dirs.push(dir);
    const error = await failureOf(readWorkbook(join(dir, "no-existe.xlsx")));
    expect(error.code).toBe("FILE_UNREADABLE");
    expect(error.message).not.toContain(dir);
  });

  it("un zip estropeado con cabecera PK da un error controlado y genérico", async () => {
    const broken = Buffer.concat([Buffer.from("PK\u0003\u0004"), Buffer.alloc(64, 7)]);
    const error = await failureOf(readWorkbook(write("catalogos.xlsx", broken)));
    expect(["INVALID_WORKBOOK", "NOT_XLSX"]).toContain(error.code);
  });

  it("un fichero vacío se rechaza", async () => {
    const error = await failureOf(readWorkbook(write("catalogos.xlsx", Buffer.alloc(0))));
    expect(error.code).toBe("NOT_XLSX");
  });
});
