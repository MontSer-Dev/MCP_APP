// Mapeo del modelo del informe al libro de Excel (Parte 13, T6; S2, S4, S6.1, S6.9, S7). Función pura: no escribe
// el archivo (eso lo hace `writeWorkbook`, que neutraliza las fórmulas de TODO texto). Aquí nada lleva fórmulas:
// las horas son valores ya calculados por el servidor.
//
// Hoja «Registro»: una fila por sesión. El día de fin va en su propia columna «Día de fin» y solo se rellena si la
// sesión cruza la medianoche (así «Hora de fin» sigue siendo una hora y el día queda explícito sin ambigüedad);
// una sesión abierta deja fin y día de fin vacíos.
// Hoja «Resumen»: una sola tabla con las columnas Sección, Concepto, Horas del mes y Horas del año (el escritor
// admite una tabla por hoja): primero el mes, el ámbito y los filtros, luego los totales y las cinco tablas.
import type {
  ReportModel,
  ReportRecordRow,
  ReportSummaryRow,
} from "../../domain/monthly-report/report-model.ts";
import type { CellInput, SheetInput, WorkbookInput } from "../../xlsx/workbook.ts";

const emptyToNull = (value: string): string | null => (value === "" ? null : value);

const RECORD_COLUMNS: SheetInput["columns"] = [
  { header: "Fecha", kind: "text", width: 12 },
  { header: "Técnico", kind: "text", width: 30 },
  { header: "Cliente", kind: "text", width: 26 },
  { header: "Subcliente", kind: "text", width: 22 },
  { header: "Proyecto", kind: "text", width: 22 },
  { header: "Presupuesto", kind: "text", width: 18 },
  { header: "Bloque", kind: "text", width: 26 },
  { header: "Hora de inicio", kind: "text", width: 14 },
  { header: "Hora de fin", kind: "text", width: 14 },
  { header: "Día de fin", kind: "text", width: 12 },
  { header: "Duración real (h)", kind: "hours", width: 18 },
  { header: "Horas imputadas (h)", kind: "hours", width: 20 },
];

function recordRow(row: ReportRecordRow): CellInput[] {
  return [
    row.date,
    row.technician,
    emptyToNull(row.client),
    emptyToNull(row.subclient),
    emptyToNull(row.project),
    emptyToNull(row.budget),
    emptyToNull(row.block),
    row.startTime,
    row.endTime,
    row.crossesMidnight ? row.endDay : null,
    row.realHours,
    row.imputedHours,
  ];
}

const SUMMARY_COLUMNS: SheetInput["columns"] = [
  { header: "Sección", kind: "text", width: 14 },
  { header: "Concepto", kind: "text", width: 44 },
  { header: "Horas del mes", kind: "hours", width: 16 },
  { header: "Horas del año", kind: "hours", width: 16 },
];

const info = (section: string, concept: string): CellInput[] => [section, concept, null, null];

function table(section: string, rows: readonly ReportSummaryRow[]): CellInput[][] {
  return rows.map((row) => [section, row.name, row.monthHours, row.yearHours]);
}

function summaryRows(model: ReportModel): CellInput[][] {
  const rows: CellInput[][] = [
    info("Informe", `Mes: ${model.month}`),
    info("Informe", `Ámbito: ${model.scope}`),
  ];
  const { technicianAlias, client, block } = model.filters;
  if (technicianAlias !== null) rows.push(info("Filtro", `Técnico: ${technicianAlias}`));
  if (client !== null) rows.push(info("Filtro", `Cliente: ${client}`));
  if (block !== null) rows.push(info("Filtro", `Bloque: ${block}`));
  if (!model.detail) {
    rows.push(
      info(
        "Nota",
        "Informe solo de resumen: el detalle por técnico exige indicar un motivo, que queda auditado.",
      ),
    );
  }
  rows.push(
    ["Totales", "Horas imputadas", model.summary.totalMonthHours, model.summary.totalYearHours],
    ["Totales", "Horas reales", model.totals.totalRealHours, null],
    ["Totales", "Horas sin presupuesto", model.totals.withoutBudgetHours, null],
    ...table("Cliente", model.summary.byClient),
    ...table("Bloque", model.summary.byBlock),
    ...table("Subcliente", model.summary.bySubclient),
    ...table("Proyecto", model.summary.byProject),
    ...table("Presupuesto", model.summary.byBudget),
  );
  return rows;
}

export function toWorkbook(model: ReportModel): WorkbookInput {
  return {
    sheets: [
      { name: "Registro", columns: RECORD_COLUMNS, rows: model.record.map(recordRow) },
      { name: "Resumen", columns: SUMMARY_COLUMNS, rows: summaryRows(model) },
    ],
  };
}
