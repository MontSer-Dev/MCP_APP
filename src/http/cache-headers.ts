// Cabeceras de caché (Parte 6, C5; refuerzo V3, S6: «encabezados apropiados de caché»). Las respuestas
// del servidor llevan datos de tareas o errores: ningún navegador ni intermediario debe guardarlas. Si la
// respuesta ya trae una política sin `no-store` (el streaming de mcp-use manda «no-cache, no-transform»,
// que sí permite guardar), se añade `no-store` sin quitar lo demás.
import type { MCPServer } from "mcp-use";

export function registerNoStore(server: MCPServer): void {
  server.use(async (c, next) => {
    await next();
    const actual = c.res.headers.get("cache-control");
    if (actual === null) c.header("Cache-Control", "no-store");
    else if (!/(^|,)\s*no-store\s*(,|$)/i.test(actual)) {
      c.header("Cache-Control", `${actual}, no-store`);
    }
  });
}
