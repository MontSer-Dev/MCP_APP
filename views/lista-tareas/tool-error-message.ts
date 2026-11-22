// Mensaje que ve la persona cuando falla una herramienta (Parte 5, widget). Si el error trae el contrato
// errorHerramienta del servidor ({ codigo, mensaje }), se muestra su mensaje, que dice cómo resolverlo
// (criterio UX). Cualquier otro fallo (por ejemplo, la validación técnica del SDK) muestra el texto genérico
// indicado, sin el detalle (CLAUDE.md: errores hacia fuera genéricos).
const CODIGOS = new Set([
  "entrada_invalida",
  "no_encontrada",
  "limite_alcanzado",
  "confirmacion_requerida",
  "no_autorizado",
  "error_interno",
]);

function contratoDe(error: unknown): { codigo: string; mensaje: string } | undefined {
  if (typeof error !== "object" || error === null || !("result" in error)) return undefined;
  const { result } = error;
  if (typeof result !== "object" || result === null || !("structuredContent" in result))
    return undefined;
  const contenido = result.structuredContent;
  if (typeof contenido !== "object" || contenido === null) return undefined;
  const { codigo, mensaje } = contenido as { codigo?: unknown; mensaje?: unknown };
  if (typeof codigo !== "string" || !CODIGOS.has(codigo) || typeof mensaje !== "string")
    return undefined;
  return { codigo, mensaje };
}

export function errorMessage(error: unknown, generico: string): string {
  return contratoDe(error)?.mensaje ?? generico;
}

export function errorCode(error: unknown): string | undefined {
  return contratoDe(error)?.codigo;
}
