// Vías por las que un texto se convierte en HTML activo en el navegador. Ninguna se permite en los
// widgets (Parte 4; ADR-003; CLAUDE.md: «prohibido inyectar HTML sin sanear»): el texto se muestra con
// JSX, que React escapa.
const UNSAFE_HTML_SINKS: ReadonlyArray<readonly [string, RegExp]> = [
  ["dangerouslySetInnerHTML", /\bdangerouslySetInnerHTML\b/],
  ["innerHTML", /\.innerHTML\b/],
  ["outerHTML", /\.outerHTML\b/],
  ["insertAdjacentHTML", /\binsertAdjacentHTML\b/],
  ["document.write", /\bdocument\.write(?:ln)?\s*\(/],
];

// Devuelve el nombre de cada vía presente en el código fuente.
export function findUnsafeHtmlSinks(source: string): string[] {
  return UNSAFE_HTML_SINKS.filter(([, pattern]) => pattern.test(source)).map(([name]) => name);
}
