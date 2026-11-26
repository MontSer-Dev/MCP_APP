// Parte 12, T5 (S6.6): redondeo de milisegundos a horas con 2 decimales para que el total redondeado cuadre
// con la suma de las filas (método del resto mayor). Aritmética entera en céntimos de hora (36 000 ms).
//
// 1) El total exacto se redondea a céntimos (mitad hacia arriba).
// 2) Cada fila se redondea hacia abajo y se anota la parte perdida.
// 3) La diferencia entre el total redondeado y la suma de las filas redondeadas (siempre entre 0 y el número de
//    filas) se reparte de un céntimo en un céntimo a las filas con mayor parte perdida; a igualdad, la fila
//    que va antes. Así cada fila difiere como mucho 0,01 h de su valor exacto.

const CENTI_MS = 36_000;

export interface RoundedHours {
  readonly rowsHours: readonly number[];
  readonly totalHours: number;
}

export function roundHoursLargestRemainder(rowsMs: readonly number[]): RoundedHours {
  if (rowsMs.some((ms) => !Number.isInteger(ms) || ms < 0)) {
    throw new RangeError("Los milisegundos deben ser enteros no negativos.");
  }
  const totalMs = rowsMs.reduce((sum, ms) => sum + ms, 0);
  const totalCenti = Math.floor((2 * totalMs + CENTI_MS) / (2 * CENTI_MS));
  const rows = rowsMs.map((ms, index) => ({
    index,
    centi: Math.floor(ms / CENTI_MS),
    lost: ms % CENTI_MS,
  }));
  let missing = totalCenti - rows.reduce((sum, r) => sum + r.centi, 0);
  const byLostPart = [...rows].sort((a, b) => b.lost - a.lost || a.index - b.index);
  for (const row of byLostPart) {
    if (missing <= 0) break;
    row.centi += 1;
    missing -= 1;
  }
  return { rowsHours: rows.map((r) => r.centi / 100), totalHours: totalCenti / 100 };
}
