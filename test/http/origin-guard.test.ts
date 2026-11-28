// Parte 6, C3 (S2.3): «Abuso: Origin presente y no permitido -> 403; sin Origin -> se acepta.» Auditoría
// H1: `allowedOrigins` de mcp-use compara solo el nombre del host y deja pasar siempre localhost en
// cualquier puerto, así que un middleware propio compara el origen exacto (esquema, host y puerto) con la
// lista de ALLOWED_ORIGINS (AM-09). La respuesta es genérica y no repite el origen recibido.
import type { TaskServer } from "../../src/mcp/tool-scopes.ts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { send } from "../characterization/mcp-use/harness.ts";
import { conToken, entornoOAuthDePrueba } from "../auth/protected-server.ts";

let server: TaskServer;

beforeAll(async () => {
  vi.stubEnv("ALLOWED_ORIGINS", undefined);
  vi.resetModules();
  entornoOAuthDePrueba();
  server = (await import("../../index.ts")).default;
  server.__primeViews({
    "lista-tareas": { kind: "inline", js: "", css: "" },
    "mi-trabajo": { kind: "inline", js: "", css: "" },
    "mi-equipo": { kind: "inline", js: "", css: "" },
    "informe-mensual": { kind: "inline", js: "", css: "" },
    "resumen-tareas": { kind: "inline", js: "", css: "" },
  });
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
    headers: {
      "mcp-protocol-version": "2026-07-28",
      "mcp-method": "tools/list",
      ...conToken(),
      ...headers,
    },
  });
}

describe("validación de la cabecera Origin", () => {
  // Parte 7 (L8): mcp-use verifica el token antes de los middlewares de server.use. Sin token, un origen
  // que solo cierra nuestro guardia recibe 401, no 403: la petición se rechaza igual, antes. Si mcp-use
  // cambiara ese orden, esta prueba lo avisaría.
  it("sin token, un origen que solo rechaza nuestro guardia recibe antes el 401 de mcp-use", async () => {
    const respuesta = await send(server, {
      body: LISTAR,
      headers: {
        "mcp-protocol-version": "2026-07-28",
        "mcp-method": "tools/list",
        origin: "http://localhost:4000",
      },
    });

    expect(respuesta.status).toBe(401);
  });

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
