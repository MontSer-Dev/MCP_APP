// Ayudas de fechas y horas del widget «Mi equipo». Los días son «AAAA-MM-DD» de Madrid; se suman días en UTC,
// que no tiene cambios de hora, para no depender de la zona horaria del navegador.
const MS_POR_DIA = 24 * 60 * 60 * 1000;

function sumarDias(dia: string, dias: number): string {
  const instante = Date.parse(`${dia}T00:00:00Z`) + dias * MS_POR_DIA;
  return new Date(instante).toISOString().slice(0, 10);
}

export function lunesAnterior(lunes: string): string {
  return sumarDias(lunes, -7);
}

export function lunesSiguiente(lunes: string): string {
  return sumarDias(lunes, 7);
}

// Horas con coma decimal y hasta dos decimales: 36.5 → «36,5 h».
export function formatoHoras(horas: number): string {
  return `${String(Math.round(horas * 100) / 100).replace(".", ",")} h`;
}
