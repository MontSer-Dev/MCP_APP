// Errores de las herramientas con la forma del contrato errorHerramienta (Parte 5, C0; decisión D-3). Un error
// del dominio conserva su código y su mensaje: son textos fijos, sin datos internos, que dicen cómo resolver
// el problema (criterio UX de la Parte 5). Cualquier otro error es error_interno con un mensaje genérico; el
// detalle original nunca sale hacia fuera (CLAUDE.md; AM-06).
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { DomainError } from "../domain/errors.ts";
import { type InternalLog, stackFrames, writeInternalLog } from "../observability/internal-log.ts";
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

// Un permiso de borrado caducado, reutilizado, de otra persona, de otro recurso o sesión, o inventado: el mismo
// mensaje para todos, para no revelar cuál de las causas es (C5; igual que borrar_tarea).
export const permisoDeBorradoNoValido = (): ToolFailure =>
  new ToolFailure(
    "confirmacion_requerida",
    "La confirmación ha caducado o no es válida. Vuelve a intentarlo.",
  );

// Parte 6, C8 (S2.7): un error interno lleva un identificador de correlación en el mensaje genérico y el
// mismo en el registro interno, con el tipo y la traza pero sin el mensaje original (puede contener datos).
export interface ToolErrorDeps {
  readonly log?: InternalLog;
  readonly newCorrelationId?: () => string;
}

function errorInterno(error: unknown, deps: ToolErrorDeps): ErrorHerramienta {
  const correlacion = (deps.newCorrelationId ?? randomUUID)();
  (deps.log ?? writeInternalLog)({
    nivel: "error",
    evento: "error_interno",
    correlacion,
    tipo: error instanceof Error ? error.name : typeof error,
    traza: stackFrames(error),
  });
  return { codigo: "error_interno", mensaje: `${MENSAJE_GENERICO} Referencia: ${correlacion}.` };
}

// La referencia de un error interno, leída del mensaje que construye `errorInterno` (formato y lectura
// viven juntos aquí). La usa la auditoría (C9) para enlazar la entrada con el registro interno.
const REFERENCIA = /Referencia: ([0-9a-f-]{36})\.$/;

export function correlationOf(contenido: unknown): string | null {
  if (typeof contenido !== "object" || contenido === null || !("mensaje" in contenido)) return null;
  const { mensaje } = contenido;
  return typeof mensaje === "string" ? (REFERENCIA.exec(mensaje)?.[1] ?? null) : null;
}

function aContrato(error: unknown, deps: ToolErrorDeps): ErrorHerramienta {
  if (error instanceof DomainError) return { codigo: error.code, mensaje: error.message };
  if (error instanceof ToolFailure) return { codigo: error.codigo, mensaje: error.message };
  return errorInterno(error, deps);
}

export function toolError(error: unknown, deps: ToolErrorDeps = {}): ToolErrorResult {
  const contrato = aContrato(error, deps);
  return {
    isError: true,
    content: [{ type: "text", text: contrato.mensaje }],
    structuredContent: contrato,
  };
}
