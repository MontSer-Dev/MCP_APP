// Reglas de los campos de una tarea (modelo de datos de docs/arquitectura.md). Se comprueban aquí aunque
// los contratos Zod ya las validen en la entrada: defensa en profundidad.
import { DomainError } from "./errors.ts";

export const MAX_TITLE_LENGTH = 120;

// Devuelve el título sin espacios en los extremos, o lanza si queda vacío o es demasiado largo.
export function validTitle(title: string): string {
  const trimmed = title.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_TITLE_LENGTH) {
    throw new DomainError("entrada_invalida", "El título debe tener entre 1 y 120 caracteres.");
  }
  return trimmed;
}
