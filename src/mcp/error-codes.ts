// Códigos de error de las herramientas (contrato errorHerramienta, Parte 2). Sin Zod: los usan el contrato del
// servidor y el widget, que así no mantiene su propia copia (aviso R2-tool-error-codes-duplicated).
export const CODIGOS_DE_ERROR = [
  "entrada_invalida",
  "no_encontrada",
  "limite_alcanzado",
  "confirmacion_requerida",
  "no_autorizado",
  "error_interno",
] as const;
