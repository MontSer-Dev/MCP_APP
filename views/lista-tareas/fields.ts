// Límites y opciones de los campos de una tarea en el widget (Parte 5). Repiten los del contrato
// (src/mcp/contracts.ts: título 1–120, descripción 1000, prioridad baja/media/alta) y los comparten el
// formulario «Nueva tarea» y la edición en línea (aviso R2-edit-row-magic-limits).
export const MAX_TITULO = 120;
export const MAX_DESCRIPCION = 1000;
export const PRIORIDADES = [
  ["baja", "Baja"],
  ["media", "Media"],
  ["alta", "Alta"],
] as const;
