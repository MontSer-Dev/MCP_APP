// Tiempo transcurrido que se ve en pantalla (D13). Se calcula desde `inicio` (UTC, hora del servidor) con el
// reloj del navegador, así que es solo orientativo: la hora válida es la del servidor, y tras cada Parar o
// Empezar el widget vuelve a pedir mi_trabajo.
const SEGUNDOS_POR_HORA = 3600;
const SEGUNDOS_POR_MINUTO = 60;

function dosCifras(valor: number): string {
  return String(valor).padStart(2, "0");
}

// «HH:MM:SS». Un inicio ilegible o en el futuro (reloj del navegador adelantado) se muestra como 00:00:00:
// nunca un tiempo negativo.
export function tiempoTranscurrido(inicio: string, ahora: number): string {
  const comienzo = Date.parse(inicio);
  const segundos = Number.isNaN(comienzo) ? 0 : Math.max(0, Math.floor((ahora - comienzo) / 1000));
  const horas = Math.floor(segundos / SEGUNDOS_POR_HORA);
  const minutos = Math.floor((segundos % SEGUNDOS_POR_HORA) / SEGUNDOS_POR_MINUTO);
  return `${dosCifras(horas)}:${dosCifras(minutos)}:${dosCifras(segundos % SEGUNDOS_POR_MINUTO)}`;
}

// Horas con coma decimal y hasta dos decimales: 5.67 → «5,67 h».
export function formatoHoras(horas: number): string {
  return `${String(Math.round(horas * 100) / 100).replace(".", ",")} h`;
}

// Para buscar sin distinguir mayúsculas ni acentos.
export function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
