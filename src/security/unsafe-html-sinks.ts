// Vías por las que un texto se convierte en HTML activo en el navegador. Ninguna se permite en los
// widgets (Parte 4; ADR-003; CLAUDE.md: «prohibido inyectar HTML sin sanear»): el texto se muestra con
// JSX, que React escapa.
const UNSAFE_HTML_SINKS: ReadonlyArray<readonly [string, RegExp]> = [
  ["dangerouslySetInnerHTML", /\bdangerouslySetInnerHTML\b/],
  // Con punto o con corchetes: nodo.innerHTML y nodo["innerHTML"].
  ["innerHTML", /\.innerHTML\b|\[\s*["'`]innerHTML["'`]\s*\]/],
  ["outerHTML", /\.outerHTML\b|\[\s*["'`]outerHTML["'`]\s*\]/],
  ["insertAdjacentHTML", /\binsertAdjacentHTML\b/],
  ["document.write", /\bdocument\.write(?:ln)?\s*\(/],
  // Avisos de la revisión de la PR A: documentos en marcos, APIs que interpretan HTML y URL javascript:.
  ["srcdoc", /\bsrcdoc\b/i],
  ["setHTMLUnsafe", /\bsetHTMLUnsafe\b/],
  ["createContextualFragment", /\bcreateContextualFragment\b/],
  ["parseFromString", /\bparseFromString\b/],
  ["javascript: URL", /\bjavascript\s*:/i],
];

// Devuelve el nombre de cada vía presente en el código fuente.
export function findUnsafeHtmlSinks(source: string): string[] {
  return UNSAFE_HTML_SINKS.filter(([, pattern]) => pattern.test(source)).map(([name]) => name);
}
