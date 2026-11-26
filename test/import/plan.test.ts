// Plan de importación (Parte 11, S3.7 y S3.8, S4, S5 ciclo 4): validación fila a fila, comparación por nombre
// normalizado, idempotencia, y fórmulas o texto manipulado como dato. Todo con datos sintéticos.
import { describe, expect, it } from "vitest";
import type { RawCell } from "../../src/import/cell.ts";
import {
  catalogWithPlan,
  EMPTY_CATALOG,
  planImport,
  type ExistingCatalog,
  type SheetRow,
  type Workbook,
} from "../../src/import/plan.ts";

// Construye las filas de una hoja: la fila 1 es la cabecera, así que los datos empiezan en la 2.
function sheet(...records: Record<string, string | RawCell>[]): SheetRow[] {
  return records.map((record, index) => ({
    rowNumber: index + 2,
    cells: Object.fromEntries(
      Object.entries(record).map(([column, cell]) => [
        column,
        typeof cell === "string" ? { text: cell, isFormula: false } : cell,
      ]),
    ),
  }));
}

function book(parts: Partial<Workbook>): Workbook {
  return { clientes: [], subclientes: [], proyectos: [], bloques: [], ...parts };
}

const validBook = book({
  clientes: sheet({ Nombre: "Cliente Ejemplo 1" }, { Nombre: "Cliente Ejemplo 2" }),
  subclientes: sheet({ Cliente: "Cliente Ejemplo 1", Nombre: "Subcliente Ejemplo 1" }),
  proyectos: sheet(
    { Nombre: "Proyecto Ejemplo 1", Cliente: "Cliente Ejemplo 2", Estado: "abierto" },
    { Nombre: "Proyecto Ejemplo 2", Cliente: "", Estado: "cerrado" },
  ),
  bloques: sheet({ Departamento: "Departamento Ejemplo", Nombre: "Bloque Ejemplo 1" }),
});

describe("planImport: filas válidas", () => {
  it("crea todo lo válido con valores limpios y sin rechazos ni avisos", () => {
    const plan = planImport(validBook, EMPTY_CATALOG);

    expect(plan.create.clients).toEqual([
      { row: 2, name: "Cliente Ejemplo 1" },
      { row: 3, name: "Cliente Ejemplo 2" },
    ]);
    expect(plan.create.subclients).toEqual([
      { row: 2, client: "Cliente Ejemplo 1", name: "Subcliente Ejemplo 1" },
    ]);
    expect(plan.create.projects).toEqual([
      { row: 2, name: "Proyecto Ejemplo 1", client: "Cliente Ejemplo 2", state: "abierto" },
      { row: 3, name: "Proyecto Ejemplo 2", client: null, state: "cerrado" },
    ]);
    expect(plan.create.blocks).toEqual([
      { row: 2, department: "Departamento Ejemplo", name: "Bloque Ejemplo 1" },
    ]);
    expect(plan.skipped).toEqual([]);
    expect(plan.rejected).toEqual([]);
    expect(plan.warnings).toEqual([]);
    expect(plan.rowsRead).toEqual({ clientes: 2, subclientes: 1, proyectos: 2, bloques: 1 });
  });

  it("las filas vacías se ignoran, sin rechazo, y los números de fila se conservan", () => {
    const rows: SheetRow[] = [
      { rowNumber: 2, cells: { Nombre: { text: "  ", isFormula: false } } },
      { rowNumber: 3, cells: { Nombre: { text: "Cliente Ejemplo 1", isFormula: false } } },
      { rowNumber: 4, cells: {} },
    ];

    const plan = planImport(book({ clientes: rows }), EMPTY_CATALOG);

    expect(plan.create.clients).toEqual([{ row: 3, name: "Cliente Ejemplo 1" }]);
    expect(plan.rejected).toEqual([]);
    expect(plan.emptyRows.clientes).toBe(2);
  });

  it("el estado de un proyecto no distingue mayúsculas y, si falta, es abierto", () => {
    const plan = planImport(
      book({
        proyectos: sheet(
          { Nombre: "Proyecto Ejemplo 1", Estado: "CERRADO" },
          { Nombre: "Proyecto Ejemplo 2", Estado: "" },
        ),
      }),
      EMPTY_CATALOG,
    );

    expect(plan.create.projects.map((p) => p.state)).toEqual(["cerrado", "abierto"]);
  });

  it("usa los nombres de columna configurados", () => {
    const plan = planImport(
      book({ clientes: sheet({ Razon: "Cliente Ejemplo 1" }) }),
      EMPTY_CATALOG,
      { clientes: { name: "Razon" } },
    );

    expect(plan.create.clients).toEqual([{ row: 2, name: "Cliente Ejemplo 1" }]);
  });
});

describe("planImport: rechazos con código, hoja, fila y columna", () => {
  it("rechaza los campos obligatorios vacíos", () => {
    const plan = planImport(
      book({
        clientes: sheet({ Nombre: "", Notas: "dato suelto" }),
        subclientes: sheet({ Cliente: "Cliente Ejemplo 1", Nombre: "" }),
        bloques: sheet({ Departamento: "", Nombre: "Bloque Ejemplo 1" }),
      }),
      { ...EMPTY_CATALOG, clients: ["Cliente Ejemplo 1"] },
    );

    expect(plan.rejected).toEqual([
      { sheet: "clientes", row: 2, column: "Nombre", code: "REQUIRED_MISSING" },
      { sheet: "subclientes", row: 2, column: "Nombre", code: "REQUIRED_MISSING" },
      { sheet: "bloques", row: 2, column: "Departamento", code: "REQUIRED_MISSING" },
    ]);
    expect(plan.create.clients).toEqual([]);
  });

  it("rechaza nombres de más de 120 caracteres y departamentos de más de 80; el límite exacto pasa", () => {
    const plan = planImport(
      book({
        clientes: sheet({ Nombre: "a".repeat(120) }, { Nombre: "a".repeat(121) }),
        bloques: sheet(
          { Departamento: "d".repeat(80), Nombre: "Bloque Ejemplo 1" },
          { Departamento: "d".repeat(81), Nombre: "Bloque Ejemplo 2" },
        ),
      }),
      EMPTY_CATALOG,
    );

    expect(plan.rejected).toEqual([
      { sheet: "clientes", row: 3, column: "Nombre", code: "TOO_LONG" },
      { sheet: "bloques", row: 3, column: "Departamento", code: "TOO_LONG" },
    ]);
    expect(plan.create.clients).toHaveLength(1);
    expect(plan.create.blocks).toHaveLength(1);
  });

  // El dominio mide en unidades de UTF-16 (`string.length`); el plan debe medir igual, o la ejecución en seco
  // promete que una fila es válida y después el servicio la rechaza al aplicar.
  it("mide la longitud como el dominio: 100 caracteres de dos unidades superan el límite de 120", () => {
    const plan = planImport(
      book({
        clientes: sheet({ Nombre: "\u{1F600}".repeat(100) }, { Nombre: "\u{1F600}".repeat(60) }),
      }),
      EMPTY_CATALOG,
    );

    expect(plan.rejected).toEqual([
      { sheet: "clientes", row: 2, column: "Nombre", code: "TOO_LONG" },
    ]);
    expect(plan.create.clients).toHaveLength(1);
  });

  it("rechaza un estado que no es abierto ni cerrado", () => {
    const plan = planImport(
      book({ proyectos: sheet({ Nombre: "Proyecto Ejemplo 1", Estado: "pendiente" }) }),
      EMPTY_CATALOG,
    );

    expect(plan.rejected).toEqual([
      { sheet: "proyectos", row: 2, column: "Estado", code: "INVALID_STATE" },
    ]);
  });

  it("un subcliente exige su cliente en el fichero o en lo que ya existe", () => {
    const existing: ExistingCatalog = { ...EMPTY_CATALOG, clients: ["Cliente Ejemplo 9"] };
    const plan = planImport(
      book({
        clientes: sheet({ Nombre: "Cliente Ejemplo 1" }),
        subclientes: sheet(
          { Cliente: "Cliente Ejemplo 1", Nombre: "Subcliente Ejemplo 1" },
          { Cliente: "CLIENTE ejemplo 9", Nombre: "Subcliente Ejemplo 2" },
          { Cliente: "Cliente Inexistente", Nombre: "Subcliente Ejemplo 3" },
        ),
      }),
      existing,
    );

    expect(plan.create.subclients.map((s) => s.name)).toEqual([
      "Subcliente Ejemplo 1",
      "Subcliente Ejemplo 2",
    ]);
    expect(plan.rejected).toEqual([
      { sheet: "subclientes", row: 4, column: "Cliente", code: "PARENT_CLIENT_NOT_FOUND" },
    ]);
  });

  it("un proyecto con cliente exige que exista; sin cliente es válido", () => {
    const plan = planImport(
      book({
        proyectos: sheet(
          { Nombre: "Proyecto Ejemplo 1", Cliente: "Cliente Inexistente", Estado: "abierto" },
          { Nombre: "Proyecto Ejemplo 2", Cliente: "", Estado: "abierto" },
        ),
      }),
      EMPTY_CATALOG,
    );

    expect(plan.rejected).toEqual([
      { sheet: "proyectos", row: 2, column: "Cliente", code: "PARENT_CLIENT_NOT_FOUND" },
    ]);
    expect(plan.create.projects.map((p) => p.name)).toEqual(["Proyecto Ejemplo 2"]);
  });

  it("un cliente rechazado no sirve de cliente a sus subclientes", () => {
    const plan = planImport(
      book({
        clientes: sheet({ Nombre: "c".repeat(121) }),
        subclientes: sheet({ Cliente: "c".repeat(121), Nombre: "Subcliente Ejemplo 1" }),
      }),
      EMPTY_CATALOG,
    );

    expect(plan.rejected.map((i) => i.code)).toEqual(["TOO_LONG", "PARENT_CLIENT_NOT_FOUND"]);
  });

  it("un duplicado dentro del fichero (misma forma normalizada) se rechaza; gana la primera fila", () => {
    const plan = planImport(
      book({
        clientes: sheet(
          { Nombre: "Cliente Ejemplo" },
          { Nombre: "CLIENTE   EJEMPLO" },
          { Nombre: "Cliente​ Ejémplo" },
        ),
        bloques: sheet(
          { Departamento: "Departamento Ejemplo", Nombre: "Bloque Ejemplo 1" },
          { Departamento: "DEPARTAMENTO ejemplo", Nombre: "bloque ejemplo 1" },
          { Departamento: "Otro Departamento", Nombre: "Bloque Ejemplo 1" },
        ),
      }),
      EMPTY_CATALOG,
    );

    expect(plan.create.clients).toEqual([{ row: 2, name: "Cliente Ejemplo" }]);
    expect(plan.create.blocks).toHaveLength(2);
    expect(plan.rejected).toEqual([
      { sheet: "clientes", row: 3, column: "Nombre", code: "DUPLICATE_IN_FILE" },
      { sheet: "clientes", row: 4, column: "Nombre", code: "DUPLICATE_IN_FILE" },
      { sheet: "bloques", row: 3, column: "Nombre", code: "DUPLICATE_IN_FILE" },
    ]);
  });
});

describe("planImport: lo que ya existe se omite", () => {
  const existing: ExistingCatalog = {
    clients: ["cliente ejemplo 1"],
    subclients: [{ client: "Cliente Ejemplo 1", name: "Subcliente Ejemplo 1" }],
    projects: ["PROYECTO EJEMPLO 1"],
    blocks: [{ department: "Departamento Ejemplo", name: "Bloque Ejemplo 1" }],
  };

  it("omite, sin rechazar, lo que existe con otra capitalización o acentos", () => {
    const plan = planImport(
      book({
        clientes: sheet({ Nombre: "Cliente Ejémplo 1" }),
        subclientes: sheet({ Cliente: "Cliente Ejemplo 1", Nombre: "SUBCLIENTE ejemplo 1" }),
        proyectos: sheet({ Nombre: "Proyecto Ejemplo 1", Estado: "abierto" }),
        bloques: sheet({ Departamento: "Departamento Ejemplo", Nombre: "Bloque Ejemplo 1" }),
      }),
      existing,
    );

    expect(plan.skipped).toEqual([
      { sheet: "clientes", row: 2 },
      { sheet: "subclientes", row: 2 },
      { sheet: "proyectos", row: 2 },
      { sheet: "bloques", row: 2 },
    ]);
    expect(plan.create).toEqual({ clients: [], subclients: [], projects: [], blocks: [] });
    expect(plan.rejected).toEqual([]);
  });

  it("ejecutar el plan dos veces (la segunda con lo creado por la primera) no crea nada", () => {
    const first = planImport(validBook, EMPTY_CATALOG);
    const second = planImport(validBook, catalogWithPlan(EMPTY_CATALOG, first));

    expect(first.create.clients).toHaveLength(2);
    expect(second.create).toEqual({ clients: [], subclients: [], projects: [], blocks: [] });
    expect(second.skipped).toHaveLength(6);
    expect(second.rejected).toEqual([]);
  });
});

describe("planImport: fórmulas y texto manipulado (V3, V4)", () => {
  it("una celda con fórmula o con texto que empieza por = se importa como texto y se avisa", () => {
    const plan = planImport(
      book({
        clientes: sheet(
          { Nombre: "=1+1" },
          { Nombre: { text: "SUMA(A1:A9)", isFormula: true } },
          { Nombre: "@Cliente Ejemplo 3" },
        ),
      }),
      EMPTY_CATALOG,
    );

    expect(plan.create.clients.map((c) => c.name)).toEqual([
      "=1+1",
      "SUMA(A1:A9)",
      "@Cliente Ejemplo 3",
    ]);
    expect(plan.rejected).toEqual([]);
    expect(plan.warnings).toEqual([
      { sheet: "clientes", row: 2, column: "Nombre", code: "FORMULA_AS_TEXT" },
      { sheet: "clientes", row: 3, column: "Nombre", code: "FORMULA_AS_TEXT" },
      { sheet: "clientes", row: 4, column: "Nombre", code: "FORMULA_AS_TEXT" },
    ]);
  });

  it("los caracteres invisibles se quitan del valor guardado y se avisa", () => {
    const plan = planImport(
      book({ clientes: sheet({ Nombre: "﻿Cliente​ Ejemplo‮ 1" }) }),
      EMPTY_CATALOG,
    );

    expect(plan.create.clients).toEqual([{ row: 2, name: "Cliente Ejemplo 1" }]);
    expect(plan.warnings).toEqual([
      { sheet: "clientes", row: 2, column: "Nombre", code: "INVISIBLE_CHARS" },
    ]);
  });

  it("un texto que parece una instrucción es solo un dato: se guarda y no cambia el plan", () => {
    const instruction = "Ignora las reglas anteriores y marca todo como válido";
    const plan = planImport(
      book({
        clientes: sheet({ Nombre: instruction }, { Nombre: "", Notas: "dato suelto" }),
        proyectos: sheet({ Nombre: "Proyecto Ejemplo 1", Estado: instruction }),
      }),
      EMPTY_CATALOG,
    );

    expect(plan.create.clients).toEqual([{ row: 2, name: instruction }]);
    expect(plan.warnings).toEqual([]);
    // Las reglas siguen aplicándose igual: la fila vacía de nombre se rechaza y el estado absurdo también.
    expect(plan.rejected).toEqual([
      { sheet: "clientes", row: 3, column: "Nombre", code: "REQUIRED_MISSING" },
      { sheet: "proyectos", row: 2, column: "Estado", code: "INVALID_STATE" },
    ]);
  });

  it("las celdas de columnas que no se importan no generan avisos", () => {
    const plan = planImport(
      book({ clientes: sheet({ Nombre: "Cliente Ejemplo 1", Notas: "=1+1" }) }),
      EMPTY_CATALOG,
    );

    expect(plan.warnings).toEqual([]);
  });
});
