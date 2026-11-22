// Validación propia de la cabecera Origin (Parte 6, C3; S2.3, AM-09). La auditoría H1 mostró que
// `allowedOrigins` de mcp-use compara solo el nombre del host y deja pasar siempre localhost en cualquier
// puerto; aquí se compara el origen exacto (esquema, host y puerto) con la lista validada al arrancar.
// Sin cabecera Origin la petición sigue (llamadas entre servidores). GET y HEAD no cambian estado y se
// dejan pasar, como hace mcp-use, porque los iframes aislados de los widgets piden sus recursos con
// `Origin: null`; leer una respuesta desde otro origen lo impide CORS (C5) y el rebinding, el Host (C4).
import type { MCPServer } from "mcp-use";

// Same JSON-RPC shape as mcp-use's own 403 (which runs first for foreign host names and echoes the host
// the caller sent), so MCP clients see one kind of rejection; the message carries no internal detail.
export const FORBIDDEN_BODY = {
  jsonrpc: "2.0",
  id: null,
  error: { code: -32000, message: "Solicitud no permitida." },
} as const;

const SAFE_METHODS = new Set(["GET", "HEAD"]);

export function registerOriginGuard(server: MCPServer, allowedOrigins: readonly string[]): void {
  const permitidos = new Set(allowedOrigins);
  server.use(async (c, next) => {
    const origin = c.req.header("origin");
    if (origin !== undefined && !SAFE_METHODS.has(c.req.method) && !permitidos.has(origin)) {
      return c.json(FORBIDDEN_BODY, 403);
    }
    await next();
  });
}
