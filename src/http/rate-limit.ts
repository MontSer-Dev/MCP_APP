// Límites de peticiones (Parte 6, C7; S2.6, AM-08 y AM-14), en memoria como el resto de la Etapa 1:
// - General: peticiones por minuto comunes a todo el servidor. No se puede contar por dirección del
//   cliente: mcp-use entrega a la aplicación solo el Request, sin el socket (`toNodeHandler` en
//   `dist/index-node.js`), y una cabecera como X-Forwarded-For la puede inventar el cliente. Riesgo
//   residual: un cliente abusivo puede agotar el cupo común; con la identidad por petición (Parte 7) se
//   podrá limitar por persona, y en el despliegue, en el borde (Parte 9).
// - Escrituras por persona: por minuto y al día, sobre las cuatro herramientas que cambian datos, aunque
//   no se haya llegado al límite general. La persona sale del contexto del servidor (`currentSubject`),
//   nunca de la petición; el widget y el modelo pasan por el mismo control.
// Al superarlos: 429, mensaje genérico en forma JSON-RPC y Retry-After con los segundos que faltan.
import type { MCPServer } from "mcp-use";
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
]);

type Limited = (decision: RateLimitDecision) => Response | undefined;

export function registerServerRateLimit<TUser>(server: MCPServer<TUser>, perMinute: number): void {
  const limitador = createRateLimiter({ limit: perMinute, windowMs: MINUTE_MS });
  server.use(async (c, next) => {
    if (SAFE_METHODS.has(c.req.method)) {
      await next();
      return;
    }
    const decision = limitador.hit(SERVER_KEY);
    if (!decision.allowed) return tooMany(c.json(TOO_MANY, 429), decision);
    await next();
  });
}

export function registerWriteRateLimit<TUser>(
  server: MCPServer<TUser>,
  options: {
    readonly perMinute: number;
    readonly perDay: number;
    readonly currentSubject: () => string;
  },
): void {
  const porMinuto = createRateLimiter({ limit: options.perMinute, windowMs: MINUTE_MS });
  const porDia = createRateLimiter({ limit: options.perDay, windowMs: DAY_MS });
  server.use(async (c, next) => {
    const escrituras = await countWriteCalls(c.req.raw);
    const persona = escrituras > 0 ? subjectOrUndefined(options.currentSubject) : undefined;
    if (persona !== undefined) {
      const respuesta: Limited = (decision) =>
        decision.allowed ? undefined : tooMany(c.json(TOO_MANY, 429), decision);
      for (let i = 0; i < escrituras; i += 1) {
        const rechazo = respuesta(porMinuto.hit(persona)) ?? respuesta(porDia.hit(persona));
        if (rechazo !== undefined) return rechazo;
      }
    }
    await next();
  });
}

function tooMany(response: Response, decision: RateLimitDecision): Response {
  response.headers.set("Retry-After", String(decision.retryAfterSeconds));
  return response;
}

// Sin identidad configurada no hay a quién contar: la herramienta ya deniega la llamada por su cuenta.
function subjectOrUndefined(currentSubject: () => string): string | undefined {
  try {
    return currentSubject();
  } catch {
    return undefined;
  }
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
