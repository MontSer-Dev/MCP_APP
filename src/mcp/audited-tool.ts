// Auditoría de las herramientas de escritura (Parte 6, C9). Envuelve el manejador: tras cada llamada
// registra una entrada con el resultado tal como lo ve el cliente. El recurso es el `id` de los argumentos
// o, al crear, el de la tarea creada; nunca el título, la descripción ni otros argumentos.
// Si el registro falla, la escritura ya está hecha y no se puede deshacer: se devuelve su resultado y el
// fallo va al registro interno con los mismos campos, para no perder la traza (sin el mensaje del fallo).
import type { AuditAction, AuditEvent, AuditLog, AuditResult } from "../domain/audit-log.ts";
import { type InternalLog, writeInternalLog } from "../observability/internal-log.ts";
import { correlationOf } from "./tool-errors.ts";

export interface AuditDeps {
  readonly audit: AuditLog;
  readonly currentSubject: () => string;
  readonly now?: () => Date;
  readonly internalLog?: InternalLog;
}

// El contenido de texto restringe el tipo genérico: así el literal `type: "text"` de cada manejador no se
// ensancha a string y el resultado sigue encajando con lo que espera mcp-use.
interface ToolOutcome {
  readonly isError?: boolean;
  readonly structuredContent?: unknown;
  readonly content: { type: "text"; text: string }[];
}

const DENIED_CODES: ReadonlySet<string> = new Set(["no_autorizado"]);

export function audited<A, R extends ToolOutcome>(
  deps: AuditDeps,
  action: AuditAction,
  tool: string,
  handler: (args: A) => Promise<R>,
): (args: A) => Promise<R> {
  return async (args) => {
    const resultado = await handler(args);
    const evento = eventFor(deps, action, tool, args, resultado);
    try {
      await deps.audit.record(evento);
    } catch {
      (deps.internalLog ?? writeInternalLog)({
        nivel: "error",
        evento: "auditoria_fallida",
        ...evento,
        occurredAt: evento.occurredAt.toISOString(),
      });
    }
    return resultado;
  };
}

function eventFor(
  deps: AuditDeps,
  action: AuditAction,
  tool: string,
  args: unknown,
  resultado: ToolOutcome,
): AuditEvent {
  const code = resultado.isError === true ? errorCode(resultado.structuredContent) : null;
  return {
    occurredAt: (deps.now ?? (() => new Date()))(),
    subject: subjectOrNull(deps.currentSubject),
    action,
    tool,
    resource: idFrom(args) ?? createdTaskId(resultado.structuredContent),
    result: classify(code),
    code,
    correlation: code === "error_interno" ? correlationOf(resultado.structuredContent) : null,
  };
}

function classify(code: string | null): AuditResult {
  if (code === null) return "correcto";
  if (code === "error_interno") return "error";
  return DENIED_CODES.has(code) ? "denegado" : "rechazado";
}

function subjectOrNull(currentSubject: () => string): string | null {
  try {
    return currentSubject();
  } catch {
    return null;
  }
}

function idFrom(args: unknown): string | null {
  if (typeof args !== "object" || args === null || !("id" in args)) return null;
  return typeof args.id === "string" ? args.id : null;
}

function createdTaskId(contenido: unknown): string | null {
  if (typeof contenido !== "object" || contenido === null || !("tarea" in contenido)) return null;
  const { tarea } = contenido;
  if (typeof tarea !== "object" || tarea === null || !("id" in tarea)) return null;
  return typeof tarea.id === "string" ? tarea.id : null;
}

function errorCode(contenido: unknown): string | null {
  if (typeof contenido !== "object" || contenido === null || !("codigo" in contenido)) return null;
  return typeof contenido.codigo === "string" ? contenido.codigo : null;
}
