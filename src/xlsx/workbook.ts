// Tipos de ENTRADA del escritor de Excel (Parte 13, T1; S2). Genéricos e independientes del dominio: un libro con
// hojas, cada hoja con columnas tipadas y filas de celdas. No importan nada de mcp-use ni del dominio.

// «text»: siempre cadena (nunca fórmula ni número). «hours»: número con dos decimales. «integer»: entero.
export type ColumnKind = "text" | "hours" | "integer";

export interface ColumnInput {
  header: string;
  kind: ColumnKind;
  // Ancho en caracteres; si falta, el de Excel por defecto.
  width?: number;
}

export type CellInput = string | number | null;

export interface SheetInput {
  // Fijo en el código; no lo controla el usuario. Se valida igualmente contra las reglas de Excel.
  name: string;
  columns: ColumnInput[];
  rows: CellInput[][];
}

export interface WorkbookInput {
  sheets: SheetInput[];
}
