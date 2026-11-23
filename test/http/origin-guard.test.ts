// Parte 6, C3 (S2.3): «Abuso: Origin presente y no permitido -> 403; sin Origin -> se acepta.» Auditoría
// H1: `allowedOrigins` de mcp-use compara solo el nombre del host y deja pasar siempre localhost en
// cualquier puerto, así que un middleware propio compara el origen exacto (esquema, host y puerto) con la
// lista de ALLOWED_ORIGINS (AM-09). La respuesta es genérica y no repite el origen recibido.
import type { MCPServer } from "mcp-use";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { send } from "../characterization/mcp-use/harness.ts";

let server: MCPServer;

beforeAll(async () => {
  vi.stubEnv("ALLOWED_ORIGINS", undefined);
  vi.resetModules();
  server = (await import("../../index.ts")).default;
  server.__primeViews({ "lista-tareas": { kind: "inline", js: "", css: "" } });
});

afterAll(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

const LISTAR = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "tools/list",
  params: {
    _meta: {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {},
    },
  },
});

function pedir(headers: Record<string, string> = {}, method = "POST") {
  return send(server, {
    method,
    body: LISTAR,
    headers: { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list", ...headers },
  });
}

describe("validación de la cabecera Origin", () => {
  it("sin cabecera Origin se acepta (llamadas entre servidores)", async () => {
    expect((await pedir()).status).toBe(200);
  });

  it.each(["http://localhost:3000", "http://127.0.0.1:3000"])(
    "acepta el origen permitido exacto %s",
    async (origin) => {
      expect((await pedir({ origin })).status).toBe(200);
    },
  );

  // Huecos de mcp-use (H1): solo los cierra el middleware propio, con su mensaje genérico.
  it.each([
    ["localhost en otro puerto", "http://localhost:4000"],
    ["el mismo host con otro esquema", "https://localhost:3000"],
    ["un origen con ruta", "http://localhost:3000/evil"],
  ])("rechaza con 403 %s, con un mensaje genérico", async (_caso, origin) => {
    const respuesta = await pedir({ origin });

    expect(respuesta.status).toBe(403);
    expect(JSON.parse(respuesta.body)).toEqual({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32000, message: "Solicitud no permitida." },
    });
  });

  // Hosts que no están en la lista: los rechaza antes la comprobación de mcp-use (allowedOrigins), con la
  // misma forma JSON-RPC; su mensaje solo repite el host que envió quien llama, sin detalle interno.
  it.each([
    ["un dominio ajeno", "https://evil.example", "Invalid Origin: evil.example"],
    ["el origen opaco de un iframe aislado", "null", "Invalid Origin header: null"],
  ])("rechaza con 403 %s", async (_caso, origin, mensaje) => {
    const respuesta = await pedir({ origin });

    expect(respuesta.status).toBe(403);
    expect(JSON.parse(respuesta.body)).toEqual({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32000, message: mensaje },
    });
  });

  it("también rechaza un DELETE con un origen no permitido", async () => {
    expect((await pedir({ origin: "https://evil.example" }, "DELETE")).status).toBe(403);
  });
});
