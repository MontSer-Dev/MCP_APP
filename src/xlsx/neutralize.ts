// Neutralización de fórmulas y limpieza de texto para las celdas de un Excel generado (Parte 13, T4; S4, S7;
// refuerzos V3 y V4). Todo texto que llega a una celda es DATO NO FIABLE: aunque la celda se escriba como cadena,
// se antepone una comilla simple si Excel podría tratarlo como fórmula al editarlo o al pegarlo (recomendación
// OWASP). Los números nunca pasan por aquí.
import { stripInvisible } from "../domain/normalize.ts";

// Caracteres que no se pueden escribir en XML 1.0: controles (`\p{Cc}`, como en `cell.ts`) salvo tabulador,
// salto de línea y retorno de carro, y los dos no caracteres U+FFFE y U+FFFF. Corromperían el fichero.
const XML_INVALID = /(?![\t\n\r])\p{Cc}|￾|￿/gu;
// Sustitutos sueltos (sin pareja): `\p{Surrogate}` con la bandera `u` solo casa con los desparejados.
const LONE_SURROGATES = /\p{Surrogate}/gu;
// Lo que se salta para saber cuál es el primer carácter «de verdad»: controles y espacios (los invisibles los
// quita antes `stripInvisible`, la misma definición que la normalización y la importación).
const SKIPPED = /[\s\p{Cc}]/u;
// Inicio de fórmula tras la compatibilidad Unicode (NFKC pasa «＝ ＋ － ＠» de ancho completo a «= + - @»).
const FORMULA_START = new Set(["=", "+", "-", "@"]);

export function removeXmlInvalid(text: string): string {
  return text.replace(XML_INVALID, "").replace(LONE_SURROGATES, "");
}

// Primer carácter visible del texto, ya normalizado, o `undefined` si no hay ninguno.
function firstVisible(text: string): string | undefined {
  for (const character of stripInvisible(text)) {
    if (!SKIPPED.test(character)) return character.normalize("NFKC")[0];
  }
  return undefined;
}

export function neutralizeText(value: string): string {
  const clean = removeXmlInvalid(value);
  const first = firstVisible(clean);
  const startsWithFormula = first !== undefined && FORMULA_START.has(first);
  const startsWithTabOrReturn = clean.startsWith("\t") || clean.startsWith("\r");
  return startsWithFormula || startsWithTabOrReturn ? `'${clean}` : clean;
}
