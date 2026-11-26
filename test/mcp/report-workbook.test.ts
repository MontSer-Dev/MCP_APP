// Parte 13 (T6; S2, S6.1, S6.9): mapeo del modelo del informe al libro de Excel (hojas «Registro» y «Resumen»).
// Es una prueba de la función pura; la lectura del .xlsx real está en download-report.test.ts. Datos SINTÉTICOS.
import { describe, expect, it } from "vitest";
import {
  NO_BUDGET_LABEL,
  type ReportModel,
  type ReportRecordRow,
} from "../../src/domain/monthly-report/report-model.ts";
import { toWorkbook } from "../../src/mcp/tools/report-workbook.ts";

const fila = (cambios: Partial<ReportRecordRow> = {}): ReportRecordRow => ({
  date: "2026-06-09",
  alias: "TEC-0001",
  displayName: "Ana P.",
  technician: "Ana P. (TEC-0001)",
  client: "Taller Norte",
  subclient: "Nave 2",
  project: "Reforma",
  budget: "P-001",
  block: "Taller / Soldadura",
  startTime: "09:00",
  endTime: "11:30",
  endDay: "2026-06-09",
  crossesMidnight: false,
  open: false,
  realHours: 2.5,
  imputedHours: 2.25,
  ...cambios,
});

function modelo(cambios: Partial<ReportModel> = {}): ReportModel {
  const fila1 = { name: "Taller Norte", monthHours: 2.25, yearHours: 10.5 };
  return {
    month: "2026-06",
    year: 2026,
    scope: "propio",
    detail: true,
    filters: { technicianAlias: null, client: null, block: null },
    record: [fila()],
    summary: {
      byClient: [fila1],
      byBlock: [{ name: "Taller / Soldadura", monthHours: 2.25, yearHours: 10.5 }],
      bySubclient: [{ name: "Nave 2", monthHours: 2.25, yearHours: 10.5 }],
      byProject: [{ name: "Reforma", monthHours: 2.25, yearHours: 10.5 }],
      byBudget: [
        { name: "P-001", monthHours: 1.25, yearHours: 5 },
        { name: NO_BUDGET_LABEL, monthHours: 1, yearHours: 5.5 },
      ],
      totalMonthHours: 2.25,
      totalYearHours: 10.5,
    },
    totals: {
      totalImputedHours: 2.25,
      totalRealHours: 2.5,
      sessionCount: 1,
      withoutBudgetHours: 1,
    },
    ...cambios,
  };
}

const hoja = (libro: ReturnType<typeof toWorkbook>, nombre: string) => {
  const found = libro.sheets.find((sheet) => sheet.name === nombre);
  if (found === undefined) throw new Error(`Falta la hoja ${nombre}`);
  return found;
};

describe("toWorkbook: hoja Registro", () => {
  it("tiene las hojas Registro y Resumen, en ese orden", () => {
    expect(toWorkbook(modelo()).sheets.map((s) => s.name)).toEqual(["Registro", "Resumen"]);
  });

  it("las columnas son las de S2 más el día de fin, y las dos últimas son horas", () => {
    const registro = hoja(toWorkbook(modelo()), "Registro");
    expect(registro.columns.map((c) => [c.header, c.kind])).toEqual([
      ["Fecha", "text"],
      ["Técnico", "text"],
      ["Cliente", "text"],
      ["Subcliente", "text"],
      ["Proyecto", "text"],
      ["Presupuesto", "text"],
      ["Bloque", "text"],
      ["Hora de inicio", "text"],
      ["Hora de fin", "text"],
      ["Día de fin", "text"],
      ["Duración real (h)", "hours"],
      ["Horas imputadas (h)", "hours"],
    ]);
  });

  it("una fila lleva el nombre visible con el alias y las horas como número", () => {
    const registro = hoja(toWorkbook(modelo()), "Registro");
    expect(registro.rows).toEqual([
      [
        "2026-06-09",
        "Ana P. (TEC-0001)",
        "Taller Norte",
        "Nave 2",
        "Reforma",
        "P-001",
        "Taller / Soldadura",
        "09:00",
        "11:30",
        null, // el día de fin solo se escribe si la sesión cruza la medianoche
        2.5,
        2.25,
      ],
    ]);
  });

  it("una sesión que cruza la medianoche dice el día de fin; una abierta deja fin y día de fin vacíos", () => {
    const cruza = fila({
      startTime: "23:00",
      endTime: "01:30",
      endDay: "2026-06-10",
      crossesMidnight: true,
    });
    const abierta = fila({ endTime: null, endDay: null, open: true });
    const registro = hoja(toWorkbook(modelo({ record: [cruza, abierta] })), "Registro");
    expect(registro.rows[0]?.slice(7, 10)).toEqual(["23:00", "01:30", "2026-06-10"]);
    expect(registro.rows[1]?.slice(7, 10)).toEqual(["09:00", null, null]);
  });

  it("un vínculo vacío sale como celda vacía y el presupuesto ausente como «Sin presupuesto»", () => {
    const sin = fila({
      client: "",
      subclient: "",
      project: "",
      block: "",
      budget: NO_BUDGET_LABEL,
    });
    const registro = hoja(toWorkbook(modelo({ record: [sin] })), "Registro");
    expect(registro.rows[0]?.slice(2, 7)).toEqual([null, null, null, NO_BUDGET_LABEL, null]);
  });

  it("sin detalle (Dirección sin motivo) el Registro lleva la cabecera y ninguna fila", () => {
    const registro = hoja(
      toWorkbook(modelo({ detail: false, record: [], scope: "resumen" })),
      "Registro",
    );
    expect(registro.columns).toHaveLength(12);
    expect(registro.rows).toEqual([]);
  });
});

describe("toWorkbook: hoja Resumen", () => {
  const filas = (libro: ReturnType<typeof toWorkbook>) => hoja(libro, "Resumen").rows;

  it("lleva los totales generales y las cinco tablas, con horas del mes y del año", () => {
    const resumen = hoja(toWorkbook(modelo()), "Resumen");
    expect(resumen.columns.map((c) => [c.header, c.kind])).toEqual([
      ["Sección", "text"],
      ["Concepto", "text"],
      ["Horas del mes", "hours"],
      ["Horas del año", "hours"],
    ]);
    const secciones = new Set(resumen.rows.map((r) => r[0]));
    for (const seccion of [
      "Totales",
      "Cliente",
      "Bloque",
      "Subcliente",
      "Proyecto",
      "Presupuesto",
    ]) {
      expect(secciones.has(seccion)).toBe(true);
    }
    expect(filas(toWorkbook(modelo()))).toContainEqual(["Totales", "Horas imputadas", 2.25, 10.5]);
    expect(filas(toWorkbook(modelo()))).toContainEqual(["Totales", "Horas reales", 2.5, null]);
    expect(filas(toWorkbook(modelo()))).toContainEqual([
      "Totales",
      "Horas sin presupuesto",
      1,
      null,
    ]);
    expect(filas(toWorkbook(modelo()))).toContainEqual(["Cliente", "Taller Norte", 2.25, 10.5]);
  });

  it("«Sin presupuesto» aparece agrupado en la tabla de presupuestos", () => {
    expect(filas(toWorkbook(modelo()))).toContainEqual(["Presupuesto", NO_BUDGET_LABEL, 1, 5.5]);
  });

  it("dice el mes, el ámbito y los filtros usados, sin identificadores", () => {
    const libro = toWorkbook(
      modelo({
        scope: "global",
        filters: { technicianAlias: "TEC-0001", client: "Taller Norte", block: null },
      }),
    );
    const rows = filas(libro);
    expect(rows).toContainEqual(["Informe", "Mes: 2026-06", null, null]);
    expect(rows).toContainEqual(["Informe", "Ámbito: global", null, null]);
    expect(rows).toContainEqual(["Filtro", "Técnico: TEC-0001", null, null]);
    expect(rows).toContainEqual(["Filtro", "Cliente: Taller Norte", null, null]);
    expect(rows.some((r) => r[0] === "Filtro" && String(r[1]).startsWith("Bloque"))).toBe(false);
  });

  it("sin detalle añade una nota que explica por qué el Registro está vacío", () => {
    const rows = filas(toWorkbook(modelo({ detail: false, record: [], scope: "resumen" })));
    expect(rows.some((r) => r[0] === "Nota" && String(r[1]).includes("motivo"))).toBe(true);
  });
});
