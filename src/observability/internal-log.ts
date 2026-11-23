// Registro interno del servidor (Parte 6, C8): una línea JSON por entrada en la salida de errores, que en
// el contenedor recoge Docker. Nunca sale hacia el cliente. Quien escribe es responsable de no incluir
// secretos, tokens ni contenido de tareas (CLAUDE.md; AUTH-007).
export type InternalLogEntry = Readonly<Record<string, unknown>>;

export type InternalLog = (entry: InternalLogEntry) => void;

export const writeInternalLog: InternalLog = (entry) => {
  process.stderr.write(`${JSON.stringify({ fecha: new Date().toISOString(), ...entry })}\n`);
};

// Solo los marcos de la traza («    at ...»), sin la cabecera «Tipo: mensaje», que puede contener datos
// (valores de una consulta, por ejemplo) e incluso líneas que imitan marcos. Si la traza no empieza por
// esa cabecera, no se registra nada de ella.
export function stackFrames(error: unknown): string | undefined {
  if (!(error instanceof Error) || error.stack === undefined) return undefined;
  const cabecera = String(error);
  if (!error.stack.startsWith(cabecera)) return undefined;
  const marcos = error.stack
    .slice(cabecera.length)
    .split("\n")
    .filter((linea) => /^\s+at /.test(linea));
  return marcos.map((linea) => linea.trim()).join("\n");
}
