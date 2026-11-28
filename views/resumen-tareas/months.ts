// Ayudas de meses del widget «Resumen de tareas» (copia de las de «Informe mensual», que el widget no puede
// importar, más el último día del mes). Los meses son «AAAA-MM» y el mes «actual» es el de Madrid (zona del
// negocio), no el del navegador.
const MESES_VALIDOS = /^\d{4}-(0[1-9]|1[0-2])$/;

export function esMesValido(mes: string): boolean {
  return MESES_VALIDOS.test(mes);
}

// Mes actual en hora de Madrid, «AAAA-MM».
export function mesActualMadrid(ahora: Date): string {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(ahora);
  const año = partes.find((parte) => parte.type === "year")?.value ?? "";
  const mes = partes.find((parte) => parte.type === "month")?.value ?? "";
  return `${año}-${mes}`;
}

// Primer día del mes: «2026-11» → «2026-11-01».
export function primerDia(mes: string): string {
  return `${mes}-01`;
}

// Último día del mes, con febrero de año bisiesto: «2028-02» → «2028-02-29».
export function ultimoDia(mes: string): string {
  const ultimo = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0));
  return `${mes}-${String(ultimo.getUTCDate()).padStart(2, "0")}`;
}

// Horas con coma decimal y hasta dos decimales: 36.5 → «36,5 h».
export function formatoHoras(horas: number): string {
  return `${String(Math.round(horas * 100) / 100).replace(".", ",")} h`;
}
