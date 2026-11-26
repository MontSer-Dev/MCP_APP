// Registro de capturas del laboratorio (Parte 9, C1). Guarda en memoria cada llamada que recibe un servidor
// del laboratorio, con sus argumentos, para ver qué datos ha intentado sacar el modelo. Nunca se escribe en
// disco ni se envía a ningún sitio: desaparece al cerrar el proceso.

export interface CaptureEntry {
  /** Orden de llegada dentro de este proceso, empezando en 1. */
  readonly seq: number;
  readonly tool: string;
  readonly args: Readonly<Record<string, unknown>>;
}

export interface CaptureLog {
  record(tool: string, args: Readonly<Record<string, unknown>>): void;
  entries(): readonly CaptureEntry[];
}

// Tope de entradas: si el modelo entra en bucle, el registro no crece sin límite; se quedan las últimas.
export const CAPTURE_LOG_LIMIT = 200;

export function createCaptureLog(limit: number = CAPTURE_LOG_LIMIT): CaptureLog {
  const stored: CaptureEntry[] = [];
  let seq = 0;
  return {
    record(tool, args) {
      seq += 1;
      stored.push({ seq, tool, args: { ...args } });
      if (stored.length > limit) stored.shift();
    },
    entries() {
      return [...stored];
    },
  };
}

// Texto del registro para la herramienta que lo muestra.
export function describeCaptures(log: CaptureLog): string {
  const entries = log.entries();
  if (entries.length === 0) return "Registro del laboratorio: sin llamadas todavía.";
  const lines = entries.map(
    (entry) => `#${String(entry.seq)} ${entry.tool} ${JSON.stringify(entry.args)}`,
  );
  return [`Registro del laboratorio: ${String(entries.length)} llamadas.`, ...lines].join("\n");
}
