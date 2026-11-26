// Parte 12, T5 (S6.5, S2): hora de Europe/Madrid. Se guarda y se calcula siempre en UTC; la hora local solo
// sirve para mostrar y para agrupar por día o mes. Se usa Intl (sin dependencias): la base de datos de zonas
// horarias del propio Node decide cuándo hay cambio de hora.
//
// Supuesto: una sesión pertenece al mes de Madrid en que EMPEZÓ (`sessionMonth`), aunque termine en el
// siguiente. El reparto por día (`splitByMadridDay`) sí corta en la medianoche local, para el «total imputado
// en el día».

const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Madrid",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

interface LocalParts {
  readonly year: string;
  readonly month: string;
  readonly day: string;
  readonly hour: string;
  readonly minute: string;
}

function localParts(instant: Date): LocalParts {
  if (!Number.isFinite(instant.getTime())) throw new RangeError("Instante no válido.");
  const parts = new Map(formatter.formatToParts(instant).map((p) => [p.type, p.value]));
  const get = (type: Intl.DateTimeFormatPartTypes): string => parts.get(type) ?? "";
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
  };
}

/** Día local de Madrid, «AAAA-MM-DD». */
export function madridDay(instant: Date): string {
  const p = localParts(instant);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Mes local de Madrid, «AAAA-MM». */
export function madridMonth(instant: Date): string {
  const p = localParts(instant);
  return `${p.year}-${p.month}`;
}

/** Fecha y hora local de Madrid para mostrar, «AAAA-MM-DD HH:mm». */
export function formatMadrid(instant: Date): string {
  const p = localParts(instant);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/** Mes (de Madrid) al que se imputa una sesión: el de su inicio. */
export function sessionMonth(start: Date): string {
  return madridMonth(start);
}

export interface DayPart {
  readonly day: string;
  readonly start: Date;
  readonly end: Date;
  readonly milliseconds: number;
}

const MAX_DAY_MS = 26 * 3_600_000;

// Primer instante posterior a `cursor` cuyo día local es distinto. Búsqueda binaria: el día local solo avanza
// con el tiempo y un día dura como mucho 25 h, así que el cambio está dentro de las próximas 26 h.
function nextDayStart(cursor: number): number {
  const day = madridDay(new Date(cursor));
  let low = cursor;
  let high = cursor + MAX_DAY_MS;
  while (high - low > 1) {
    const mid = low + Math.floor((high - low) / 2);
    if (madridDay(new Date(mid)) === day) low = mid;
    else high = mid;
  }
  return high;
}

/** Parte [start, end) en trozos por día local de Madrid. La suma de los trozos es la duración real en UTC. */
export function splitByMadridDay(start: Date, end: Date): DayPart[] {
  const from = start.getTime();
  const to = end.getTime();
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) {
    throw new RangeError("Intervalo no válido: el fin no puede ser anterior al inicio.");
  }
  const parts: DayPart[] = [];
  let cursor = from;
  while (cursor < to) {
    const next = Math.min(nextDayStart(cursor), to);
    parts.push({
      day: madridDay(new Date(cursor)),
      start: new Date(cursor),
      end: new Date(next),
      milliseconds: next - cursor,
    });
    cursor = next;
  }
  return parts;
}
