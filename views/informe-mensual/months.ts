// Ayudas de meses del widget «Informe mensual». Los meses son «AAAA-MM» y el mes «actual» es el de Madrid
// (zona del negocio), no el del navegador.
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

// Mes anterior a uno dado: «2027-01» → «2026-12».
export function mesAnterior(mes: string): string {
  const año = Number(mes.slice(0, 4));
  const numero = Number(mes.slice(5, 7));
  const [añoAnterior, mesAnteriorNumero] = numero === 1 ? [año - 1, 12] : [año, numero - 1];
  return `${String(añoAnterior).padStart(4, "0")}-${String(mesAnteriorNumero).padStart(2, "0")}`;
}

// Horas con coma decimal y hasta dos decimales: 36.5 → «36,5 h».
export function formatoHoras(horas: number): string {
  return `${String(Math.round(horas * 100) / 100).replace(".", ",")} h`;
}
