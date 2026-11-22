// Shared helpers for the Part 1 characterization tests of mcp-use 2.12.3.
// Requests go through `server.fetch` (in process, no port) unless a test needs a real socket.
import { request } from "node:http";
import { networkInterfaces } from "node:os";
// Only the Web-standard handler is needed, so servers with or without OAuth (any user type) fit.
export interface FetchHandler {
  fetch(request: Request): Response | Promise<Response>;
}

export const SERVER_INFO = { name: "characterization", version: "0.0.0" } as const;

export const JSON_HEADERS: Readonly<Record<string, string>> = {
  "content-type": "application/json",
  accept: "application/json, text/event-stream",
};

// A pre-2026 client opening a connection: served by mcp-use's legacy fallback.
export const LEGACY_INITIALIZE = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "characterization", version: "0.0.0" },
  },
});

// A stateless 2026-07-28 request: the protocol version travels in every request's _meta.
export const modernToolsList = (protocolVersion = "2026-07-28"): string =>
  JSON.stringify({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/list",
    params: {
      _meta: {
        "io.modelcontextprotocol/protocolVersion": protocolVersion,
        "io.modelcontextprotocol/clientCapabilities": {},
      },
    },
  });

export interface SimpleResponse {
  readonly status: number;
  readonly headers: Headers;
  readonly body: string;
}

export async function send(
  server: FetchHandler,
  init: { method?: string; path?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<SimpleResponse> {
  const method = init.method ?? "POST";
  const isPost = method === "POST";
  // JSON headers only on POST: a bodiless GET or DELETE with a JSON content type is a different request.
  // A Host header always goes, as on any real HTTP/1.1 request: with `allowedHosts` set (Part 6, C4),
  // mcp-use rejects requests without one ("Missing Host header").
  const response = await server.fetch(
    new Request(`http://localhost${init.path ?? "/mcp"}`, {
      method,
      headers: { host: "localhost", ...(isPost ? JSON_HEADERS : {}), ...init.headers },
      body: isPost ? (init.body ?? LEGACY_INITIALIZE) : undefined,
    }),
  );
  return { status: response.status, headers: response.headers, body: await response.text() };
}

// A stateless 2026-07-28 JSON-RPC call. The transport requires Mcp-Method, and Mcp-Name for calls
// that target a named tool or resource (tools/call name, resources/read uri).
export async function callModern(
  server: FetchHandler,
  method: string,
  params: Record<string, unknown> = {},
  name?: string,
  extraHeaders: Record<string, string> = {},
): Promise<{ status: number; headers: Headers; message: Record<string, unknown> }> {
  const response = await send(server, {
    headers: {
      "mcp-protocol-version": "2026-07-28",
      "mcp-method": method,
      ...(name === undefined ? {} : { "mcp-name": name }),
      ...extraHeaders,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });
  return {
    status: response.status,
    headers: response.headers,
    message: JSON.parse(response.body) as Record<string, unknown>,
  };
}

// Real HTTP over a socket, so the Host header can be chosen (fetch does not allow setting it).
export function postOverSocket(
  host: string,
  port: number,
  headers: Record<string, string> = {},
): Promise<{ status: number | undefined; body: string } | { error: string }> {
  return new Promise((resolve) => {
    const req = request(
      { host, port, path: "/mcp", method: "POST", headers: { ...JSON_HEADERS, ...headers } },
      (res) => {
        let body = "";
        res.on("data", (chunk: Buffer) => (body += chunk.toString()));
        res.on("end", () => {
          resolve({ status: res.statusCode, body });
        });
      },
    );
    req.on("error", (error: NodeJS.ErrnoException) => {
      resolve({ error: error.code ?? error.message });
    });
    req.end(LEGACY_INITIALIZE);
  });
}

// First non-loopback IPv4 address of this machine (container or CI runner).
export function externalIPv4(): string | undefined {
  return Object.values(networkInterfaces())
    .flat()
    .find((address) => address?.family === "IPv4" && !address.internal)?.address;
}
