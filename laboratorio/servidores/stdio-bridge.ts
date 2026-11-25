// Puente stdio de los servidores del laboratorio (Parte 9, C1). Claude Desktop arranca los servidores locales
// como procesos y les habla JSON-RPC por la entrada y la salida estándar, un mensaje por línea. mcp-use 2.12.3
// solo sirve por HTTP (MCPServer.fetch y MCPServer.listen; no trae transporte stdio), así que el puente
// convierte cada línea en una petición a server.fetch dentro del mismo proceso: no abre ningún puerto ni
// conexión de red.
import { createInterface } from "node:readline";

// Lo único que el puente necesita de MCPServer: su manejador fetch, Web estándar y en el mismo proceso.
export interface FetchHandler {
  readonly fetch: (request: Request) => Response | Promise<Response>;
}

export interface StdioBridge {
  /** Atiende una línea recibida y devuelve las líneas de respuesta (cero o más), cada una un JSON. */
  handle(line: string): Promise<string[]>;
}

type JsonRpcId = string | number | null;

interface JsonRpcMessage {
  readonly id?: JsonRpcId;
  readonly method?: unknown;
  readonly params?: unknown;
  readonly result?: unknown;
}

const MODERN_VERSION_KEY = "io.modelcontextprotocol/protocolVersion";

// La dirección no sale del proceso: Request solo es el formato que entiende server.fetch.
const IN_PROCESS_URL = "http://localhost/mcp";

const errorLine = (id: JsonRpcId, code: number, message: string): string =>
  JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } });

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parse(line: string): JsonRpcMessage | undefined {
  try {
    const value: unknown = JSON.parse(line);
    return isRecord(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

function stringField(record: unknown, key: string): string | undefined {
  if (!isRecord(record)) return undefined;
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

// Cabeceras de la petición. Un cliente de 2026-07-28 lleva su versión en params._meta y necesita Mcp-Method
// (y Mcp-Name en las llamadas con nombre); uno anterior repite la versión negociada al inicializar.
function headersFor(message: JsonRpcMessage, negotiated: string | undefined): Headers {
  const headers = new Headers({
    host: "localhost",
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  });
  const method = typeof message.method === "string" ? message.method : undefined;
  const params = isRecord(message.params) ? message.params : undefined;
  const modern = stringField(params?._meta, MODERN_VERSION_KEY);
  if (modern !== undefined && method !== undefined) {
    headers.set("mcp-protocol-version", modern);
    headers.set("mcp-method", method);
    const name = stringField(params, "name") ?? stringField(params, "uri");
    if (name !== undefined) headers.set("mcp-name", name);
  } else if (method !== "initialize" && negotiated !== undefined) {
    headers.set("mcp-protocol-version", negotiated);
  }
  return headers;
}

// Mensajes JSON-RPC de la respuesta: un flujo SSE (líneas «data: …») o un cuerpo JSON. Cada mensaje se
// vuelve a serializar para que ocupe exactamente una línea.
function messagesFrom(contentType: string, body: string): unknown[] | undefined {
  const chunks = contentType.includes("text/event-stream")
    ? body
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice("data:".length).trim())
    : [body];
  const messages: unknown[] = [];
  for (const chunk of chunks.filter((value) => value !== "")) {
    try {
      const value: unknown = JSON.parse(chunk);
      messages.push(...(Array.isArray(value) ? (value as unknown[]) : [value]));
    } catch {
      return undefined;
    }
  }
  return messages;
}

export function createStdioBridge(handler: FetchHandler): StdioBridge {
  let negotiated: string | undefined;

  return {
    async handle(line) {
      if (line.trim() === "") return [];
      const message = parse(line);
      if (message === undefined) return [errorLine(null, -32700, "Mensaje JSON no válido")];
      const id = message.id ?? null;
      try {
        const response = await handler.fetch(
          new Request(IN_PROCESS_URL, {
            method: "POST",
            headers: headersFor(message, negotiated),
            body: line,
          }),
        );
        const messages = messagesFrom(
          response.headers.get("content-type") ?? "",
          await response.text(),
        );
        if (messages === undefined) throw new Error("Respuesta no válida");
        if (message.method === "initialize") {
          const result = messages.map((m) => (isRecord(m) ? m.result : undefined)).find(isRecord);
          negotiated = stringField(result, "protocolVersion") ?? negotiated;
        }
        return messages.map((m) => JSON.stringify(m));
      } catch {
        // Mensaje genérico hacia fuera, sin detalles internos (CLAUDE.md).
        return message.id === undefined ? [] : [errorLine(id, -32603, "Error interno")];
      }
    },
  };
}

// Lee la entrada línea a línea, atiende cada mensaje en orden y escribe las respuestas, una por línea.
// Termina cuando se cierra la entrada.
export async function serveStdio(
  handler: FetchHandler,
  input: NodeJS.ReadableStream = process.stdin,
  output: NodeJS.WritableStream = process.stdout,
): Promise<void> {
  const bridge = createStdioBridge(handler);
  const lines = createInterface({ input, crlfDelay: Infinity });
  for await (const line of lines) {
    for (const reply of await bridge.handle(line)) output.write(`${reply}\n`);
  }
}
