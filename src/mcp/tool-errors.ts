// Errores de las herramientas con la forma del contrato errorHerramienta (Parte 5, C0; decisión D-3). Un error
// del dominio conserva su código y su mensaje: son textos fijos, sin datos internos, que dicen cómo resolver
// el problema (criterio UX de la Parte 5). Cualquier otro error es error_interno con un mensaje genérico; el
// detalle original nunca sale hacia fuera (CLAUDE.md; AM-06).
import type { z } from "zod";
import { DomainError } from "../domain/errors.ts";
import type { errorHerramienta } from "./contracts.ts";

type ErrorHerramienta = z.infer<typeof errorHerramienta>;

const MENSAJE_GENERICO = "Ha ocurrido un error. Inténtalo de nuevo más tarde.";

// Alias de tipo (no interface): el resultado de herramienta de mcp-use exige una firma de índice.
export type ToolErrorResult = {
  isError: true;
  content: { type: "text"; text: string }[];
  structuredContent: ErrorHerramienta;
};

// Fallo propio de una herramienta que no es una regla del dominio (por ejemplo, un permiso de borrado que no
// vale, C5): lleva un código del contrato y un mensaje fijo que dice qué hacer.
export class ToolFailure extends Error {
  readonly codigo: ErrorHerramienta["codigo"];

  constructor(codigo: ErrorHerramienta["codigo"], mensaje: string) {
    super(mensaje);
    this.name = "ToolFailure";
    this.codigo = codigo;
  }
}

function aContrato(error: unknown): ErrorHerramienta {
  if (error instanceof DomainError) return { codigo: error.code, mensaje: error.message };
  if (error instanceof ToolFailure) return { codigo: error.codigo, mensaje: error.message };
  return { codigo: "error_interno", mensaje: MENSAJE_GENERICO };
}

export function toolError(error: unknown): ToolErrorResult {
  const contrato = aContrato(error);
  return {
    isError: true,
    content: [{ type: "text", text: contrato.mensaje }],
    structuredContent: contrato,
  };
}
