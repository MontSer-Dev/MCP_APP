// Cabeceras de las respuestas propias del servidor (Parte 6):
// - Caché (C5; refuerzo V3, S6: «encabezados apropiados de caché»): las respuestas llevan datos de tareas o
//   errores y nadie debe guardarlas. Si la respuesta ya trae una política sin `no-store` (el streaming de
//   mcp-use manda «no-cache, no-transform», que sí permite guardar), se añade `no-store` sin quitar lo demás.
// - Seguridad (C11, lista ASVS nivel 1 en docs/seguridad/asvs-parte-06.md): `nosniff` para que el
//   navegador no reinterprete el tipo de contenido y `Referrer-Policy: no-referrer` para no filtrar URLs.
// Los 403 propios de mcp-use (Host y Origin con host ajeno) se generan antes de cualquier middleware y no
// pasan por aquí (aviso A1 del verificador de la PR A).
import type { MCPServer } from "mcp-use";

export function registerResponseHeaders<TUser>(server: MCPServer<TUser>): void {
  server.use(async (c, next) => {
    await next();
    const actual = c.res.headers.get("cache-control");
    if (actual === null) c.header("Cache-Control", "no-store");
    else if (!/(^|,)\s*no-store\s*(,|$)/i.test(actual)) {
      c.header("Cache-Control", `${actual}, no-store`);
    }
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "no-referrer");
  });
}
