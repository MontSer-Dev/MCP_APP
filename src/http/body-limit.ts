// Límite de tamaño del cuerpo (Parte 6, C6; S2.6, AM-08): por encima de `maxBytes`, 413 con un mensaje
// genérico. Se rechaza ya por la cabecera Content-Length cuando la trae; si no la trae (envío por trozos),
// se lee el cuerpo contando bytes y se corta en cuanto supera el límite, sin cargar el resto en memoria.
// Un cuerpo aceptado se vuelve a entregar intacto a mcp-use.
// Orden real (comprobado en `dist/index-node.js`): en el endpoint MCP, mcp-use lee antes una copia del
// cuerpo para clasificar la petición, con su propio tope de 4 MB (413) y 400 si no es JSON; este límite,
// más estricto, se aplica después.
import type { MCPServer } from "mcp-use";
import { jsonRpcErrorBody } from "./json-rpc-error.js";

const TOO_LARGE = jsonRpcErrorBody("Solicitud demasiado grande.");

export function registerBodyLimit(server: MCPServer, maxBytes: number): void {
  server.use(async (c, next) => {
    const declarado = c.req.header("content-length");
    if (declarado !== undefined && Number(declarado) > maxBytes) return c.json(TOO_LARGE, 413);

    const cuerpo = c.req.raw.body;
    if (cuerpo === null) {
      await next();
      return;
    }
    const leido = await readUpTo(cuerpo, maxBytes);
    if (leido === undefined) return c.json(TOO_LARGE, 413);
    c.req.raw = new Request(c.req.raw, { body: leido });
    await next();
  });
}

// Devuelve los bytes del flujo, o `undefined` si superan `maxBytes` (y entonces cancela la lectura).
async function readUpTo(
  flujo: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer> | undefined> {
  const lector = flujo.getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await lector.cancel();
      return undefined;
    }
    trozos.push(value);
  }
  const bytes = new Uint8Array(new ArrayBuffer(total));
  let posicion = 0;
  for (const trozo of trozos) {
    bytes.set(trozo, posicion);
    posicion += trozo.byteLength;
  }
  return bytes;
}
