// Límites de peticiones (Parte 6, C7; S2.6, AM-08 y AM-14), en memoria como el resto de la Etapa 1:
// - General: peticiones por minuto comunes a todo el servidor. No se puede contar por dirección del
//   cliente: mcp-use entrega a la aplicación solo el Request, sin el socket (`toNodeHandler` en
//   `dist/index-node.js`), y una cabecera como X-Forwarded-For la puede inventar el cliente. Solo cuentan
//   las peticiones autenticadas: mcp-use responde el 401 de OAuth antes de los middlewares de
//   `server.use`, así que las peticiones sin token o con un token inválido no gastan cupo (lo midió la
//   prueba de carga de la Parte 9 y lo fija test/http/rate-limit-sin-token.test.ts). Riesgo residual:
//   una persona autenticada abusiva puede agotar el cupo común; lo reduce el límite por persona. Las
//   peticiones sin token no tienen límite en la aplicación: las frenan los límites de tamaño y de tiempo
//   del borde (Caddy, Parte 9, A4).
// - Por persona (Parte 7, C9): peticiones por minuto de cada persona, menor que el general para que una
//   sola no agote el cupo común. Se registra antes que el general (index.ts): lo que rechaza no gasta
//   cupo común. La persona sale del token ya verificado (`subjectOf`).
// - Escrituras por persona: por minuto y al día, sobre las herramientas que cambian datos y las del informe mensual (`WRITE_TOOLS`), aunque
//   no se haya llegado al límite general. La persona sale del token ya verificado (`subjectOf`, Parte 7),
//   nunca de los argumentos ni de una cabecera sin verificar; el widget y el modelo pasan por el mismo
//   control. Sin identidad verificable no se cuenta: mcp-use ya ha rechazado esa petición con 401.
// Al superarlos: 429, mensaje genérico en forma JSON-RPC y Retry-After con los segundos que faltan.
// Además (Parte 9, B1), cada rechazo escribe en el registro interno un evento `limite_superado` que solo
// nombra el límite: nunca la persona, el token ni el cuerpo (docs/monitorizacion.md, sección 2.3).
import type { MCPServer } from "mcp-use";
import { type InternalLog, writeInternalLog } from "../observability/internal-log.js";
import { jsonRpcErrorBody } from "./json-rpc-error.js";
import { createRateLimiter, type RateLimitDecision } from "./rate-limiter.js";

const TOO_MANY = jsonRpcErrorBody("Demasiadas solicitudes. Inténtalo de nuevo más tarde.");
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const SERVER_KEY = "servidor";
// GET y HEAD sirven recursos estáticos del widget y del Inspector (decenas por carga en desarrollo) y no
// gastan cupo; el trabajo del servidor (MCP) llega por POST.
const SAFE_METHODS = new Set(["GET", "HEAD"]);

export const WRITE_TOOLS: ReadonlySet<string> = new Set([
  "crear_tarea",
  "completar_tarea",
  "editar_tarea",
  "borrar_tarea",
  // Parte 11: escrituras de catálogos y presupuestos. La lista es cerrada: una herramienta de escritura que no
  // esté aquí se salta los límites de escrituras por minuto y por día.
  "gestionar_catalogo",
  // Parte 12: iniciar y parar son escrituras acotadas (D7); corregir y anular son solo de la App.
  "iniciar_tarea",
  "parar_tarea",
  "corregir_sesion",
  "anular_sesion",
  "gestionar_presupuestos",
  // Parte 13: generar y descargar el informe mensual no escriben datos del usuario, pero son operaciones
  // sensibles (datos de varios técnicos, exportación) y costosas (lee un año de sesiones y construye un libro en
  // memoria), así que cuentan en los límites de escrituras por minuto y por día.
  "generar_informe",
  "descargar_informe",
]);

/** Límite que ha rechazado una petición; conjunto cerrado (docs/monitorizacion.md, sección 2.3). */
export type LimitKind = "servidor" | "persona" | "escrituras_minuto" | "escrituras_dia";

export function registerServerRateLimit<TUser>(
  server: MCPServer<TUser>,
  perMinute: number,
  log: InternalLog = writeInternalLog,
): void {
  const limitador = createRateLimiter({ limit: perMinute, windowMs: MINUTE_MS });
  server.use(async (c, next) => {
    if (SAFE_METHODS.has(c.req.method)) {
      await next();
      return;
    }
    const decision = limitador.hit(SERVER_KEY);
    if (!decision.allowed) return tooMany(c.json(TOO_MANY, 429), decision, "servidor", log);
    await next();
  });
}

/** Identificador interno de quien hace la petición, o undefined si no se puede verificar. */
export type SubjectOf = (request: Request) => Promise<string | undefined>;

export function registerPersonRateLimit<TUser>(
  server: MCPServer<TUser>,
  options: {
    readonly perMinute: number;
    readonly subjectOf: SubjectOf;
    readonly log?: InternalLog;
  },
): void {
  const log = options.log ?? writeInternalLog;
  const limitador = createRateLimiter({ limit: options.perMinute, windowMs: MINUTE_MS });
  server.use(async (c, next) => {
    // Sin identidad verificable no se cuenta aquí (el límite general sí la cuenta): en el endpoint MCP,
    // mcp-use ya ha rechazado esa petición con 401.
    const persona = SAFE_METHODS.has(c.req.method) ? undefined : await options.subjectOf(c.req.raw);
    if (persona !== undefined) {
      const decision = limitador.hit(persona);
      if (!decision.allowed) return tooMany(c.json(TOO_MANY, 429), decision, "persona", log);
    }
    await next();
  });
}

export function registerWriteRateLimit<TUser>(
  server: MCPServer<TUser>,
  options: {
    readonly perMinute: number;
    readonly perDay: number;
    readonly subjectOf: SubjectOf;
    readonly log?: InternalLog;
  },
): void {
  const log = options.log ?? writeInternalLog;
  const porMinuto = createRateLimiter({ limit: options.perMinute, windowMs: MINUTE_MS });
  const porDia = createRateLimiter({ limit: options.perDay, windowMs: DAY_MS });
  server.use(async (c, next) => {
    const escrituras = await countWriteCalls(c.req.raw);
    const persona = escrituras > 0 ? await options.subjectOf(c.req.raw) : undefined;
    if (persona !== undefined) {
      const respuesta = (decision: RateLimitDecision, limite: LimitKind): Response | undefined =>
        decision.allowed ? undefined : tooMany(c.json(TOO_MANY, 429), decision, limite, log);
      for (let i = 0; i < escrituras; i += 1) {
        const rechazo =
          respuesta(porMinuto.hit(persona), "escrituras_minuto") ??
          respuesta(porDia.hit(persona), "escrituras_dia");
        if (rechazo !== undefined) return rechazo;
      }
    }
    await next();
  });
}

function tooMany(
  response: Response,
  decision: RateLimitDecision,
  limite: LimitKind,
  log: InternalLog,
): Response {
  log({ evento: "limite_superado", nivel: "aviso", limite });
  response.headers.set("Retry-After", String(decision.retryAfterSeconds));
  return response;
}

// Llamadas JSON-RPC «tools/call» a herramientas de escritura en el cuerpo (una o un lote). Un cuerpo que
// no es JSON no cuenta: mcp-use lo rechaza después.
async function countWriteCalls(request: Request): Promise<number> {
  if (request.method !== "POST") return 0;
  let cuerpo: unknown;
  try {
    cuerpo = await request.clone().json();
  } catch {
    return 0;
  }
  const mensajes: unknown[] = Array.isArray(cuerpo) ? cuerpo : [cuerpo];
  return mensajes.filter(isWriteCall).length;
}

function isWriteCall(mensaje: unknown): boolean {
  if (typeof mensaje !== "object" || mensaje === null) return false;
  const { method, params } = mensaje as { method?: unknown; params?: { name?: unknown } };
  return (
    method === "tools/call" && typeof params?.name === "string" && WRITE_TOOLS.has(params.name)
  );
}
