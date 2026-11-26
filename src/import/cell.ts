// Limpieza de una celda importada (Parte 11, S3.8 y S7; refuerzos V3 y V4). El lector real del Excel entrega el
// texto de la celda SIN evaluar nada. Aquí la celda se trata como DATO NO FIABLE: nunca se interpreta como
// fórmula ni como instrucción para un asistente; solo se limpia y se anotan avisos.
import { stripInvisible } from "../domain/normalize.ts";

// Lo que el lector real rellena: el texto de la celda y si en el Excel era una fórmula.
export interface RawCell {
  text: string;
  isFormula: boolean;
}

export type CellNote = "FORMULA_AS_TEXT" | "INVISIBLE_CHARS";

export interface CleanCell {
  // Texto que se guardará: sin caracteres invisibles, sin espacios sobrantes, pero SIN cambiar su contenido
  // (una fórmula se guarda como el texto literal que es).
  value: string;
  notes: CellNote[];
}

// Controles, salvo tabulador y saltos de línea, que se tratan como espacios. El resto de lo invisible (ancho
// cero, BOM, controles de dirección, guion blando, etiquetas, selectores de variación, rellenos de hangul,
// braille en blanco) lo define `stripInvisible`, la misma definición que usan la normalización y los nombres.
const CONTROLS = /(?![\t\n\r])\p{Cc}/gu;
// Inicio típico de una fórmula en una hoja de cálculo.
const FORMULA_START = /^[=+\-@]/;

export function cleanCell(cell: RawCell): CleanCell {
  const notes: CellNote[] = [];
  const withoutInvisible = stripInvisible(cell.text).replace(CONTROLS, "");
  if (withoutInvisible !== cell.text) notes.push("INVISIBLE_CHARS");

  const value = withoutInvisible.replace(/\s+/gu, " ").trim();
  if (cell.isFormula || FORMULA_START.test(value)) notes.push("FORMULA_AS_TEXT");

  return { value, notes };
}
