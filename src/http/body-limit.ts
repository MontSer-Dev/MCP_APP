// Límite de tamaño del cuerpo (Parte 6, C6; S2.6, AM-08): por encima de `maxBytes`, 413 con un mensaje
// genérico. Se rechaza ya por la cabecera Content-Length cuando la trae; si no la trae (envío por trozos),
// se lee el cuerpo contando bytes y se corta en cuanto supera el límite, sin cargar el resto en memoria.
// Se lee una copia: la petición aceptada llega intacta a mcp-use.
// Orden real (comprobado en `dist/index-node.js`): en el endpoint MCP, mcp-use lee antes una copia del
// cuerpo para clasificar la petición, con su propio tope de 4 MB (413) y 400 si no es JSON; después
// verifica el token (Parte 7: sin token válido, 401 antes de llegar aquí); este límite, más estricto, va
// después.
import type { MCPServer } from "mcp-use";
import { jsonRpcErrorBody } from "./json-rpc-error.js";

const TOO_LARGE = jsonRpcErrorBody("Solicitud demasiado grande.");

export function registerBodyLimit<TUser>(server: MCPServer<TUser>, maxBytes: number): void {
  server.use(async (c, next) => {
    const declarado = c.req.header("content-length");
    if (declarado !== undefined && Number(declarado) > maxBytes) return c.json(TOO_LARGE, 413);

    // Se cuentan los bytes de una copia y la petición original sigue intacta: mcp-use guarda la identidad
    // verificada del token asociada a ese objeto Request (Parte 7), y sustituirlo la perdería.
    const cuerpo = c.req.raw.body === null ? null : c.req.raw.clone().body;
    if (cuerpo !== null && !(await fitsWithin(cuerpo, maxBytes))) return c.json(TOO_LARGE, 413);
    await next();
  });
}

// true si el flujo cabe en `maxBytes`; si lo supera, cancela la lectura en ese momento y devuelve false.
async function fitsWithin(flujo: ReadableStream<Uint8Array>, maxBytes: number): Promise<boolean> {
  const lector = flujo.getReader();
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) return true;
    total += value.byteLength;
    if (total > maxBytes) {
      // Sin await: en una copia (tee), la cancelación solo se resuelve cuando se cancela también la
      // otra rama, que es la de mcp-use; esperarla dejaría la petición colgada.
      // Un fallo al cancelar no cambia la respuesta (413), y sin capturar podría tumbar el proceso.
      lector.cancel().catch(() => undefined);
      return false;
    }
  }
}
