// Parte 6, C5 (S2.5): «CORS restringido a la lista de orígenes permitidos (configurable por entorno).»
// Refuerzo V3 (S6): «encabezados apropiados de caché». Y la decisión sobre `legacy` (H5, S8): los clientes
// 2025-11-25 siguen aceptados porque Claude Desktop entra por mcp-remote@0.16.4, que habla esa versión.
import type { TaskServer } from "../../src/mcp/tool-scopes.ts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { LEGACY_INITIALIZE, send } from "../characterization/mcp-use/harness.ts";
import { conToken, entornoOAuthDePrueba } from "../auth/protected-server.ts";

let server: TaskServer;

beforeAll(async () => {
  vi.stubEnv("ALLOWED_ORIGINS", "https://app.example.com,http://localhost:3000");
  vi.stubEnv("ALLOWED_HOSTS", undefined);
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

const MODERNO = {
  "mcp-protocol-version": "2026-07-28",
  "mcp-method": "tools/list",
  ...conToken(),
};

describe("CORS restringido a ALLOWED_ORIGINS", () => {
  it("una petición preliminar de un origen permitido recibe ese origen exacto y sin credenciales", async () => {
    const respuesta = await send(server, {
      method: "OPTIONS",
      headers: { origin: "https://app.example.com", "access-control-request-method": "POST" },
    });

    expect(respuesta.status).toBe(204);
    expect(respuesta.headers.get("access-control-allow-origin")).toBe("https://app.example.com");
    expect(respuesta.headers.get("access-control-allow-credentials")).toBeNull();
    expect(respuesta.headers.get("access-control-allow-methods")).toBe("GET, HEAD, POST, OPTIONS");
  });

  it("un POST de un origen permitido puede leerse desde ese origen", async () => {
    const respuesta = await send(server, {
      body: LISTAR,
      headers: { ...MODERNO, origin: "https://app.example.com" },
    });

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("access-control-allow-origin")).toBe("https://app.example.com");
  });

  it("a un origen ajeno nunca le da permiso CORS, ni siquiera en un GET", async () => {
    const respuesta = await send(server, {
      method: "GET",
      headers: { origin: "https://evil.example" },
    });

    expect(respuesta.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("cabeceras de caché", () => {
  it("las respuestas del endpoint MCP llevan Cache-Control: no-store", async () => {
    const respuesta = await send(server, { body: LISTAR, headers: MODERNO });

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("cache-control")).toBe("no-store");
  });

  it("los rechazos por origen también llevan Cache-Control: no-store", async () => {
    const respuesta = await send(server, {
      body: LISTAR,
      headers: { ...MODERNO, origin: "http://localhost:4000" },
    });

    expect(respuesta.status).toBe(403);
    expect(respuesta.headers.get("cache-control")).toBe("no-store");
  });
});

// Parte 6, C11 (lista ASVS nivel 1, docs/seguridad/asvs-parte-06.md): cabeceras de seguridad en todas las
// respuestas propias, y ninguna que revele el software o su versión.
describe("cabeceras de seguridad", () => {
  it.each([
    ["una respuesta MCP", { body: LISTAR, headers: MODERNO }],
    [
      "un rechazo por origen",
      { body: LISTAR, headers: { ...MODERNO, origin: "http://localhost:4000" } },
    ],
  ])("%s lleva nosniff y Referrer-Policy: no-referrer", async (_caso, peticion) => {
    const respuesta = await send(server, peticion);

    expect(respuesta.headers.get("x-content-type-options")).toBe("nosniff");
    expect(respuesta.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("ninguna cabecera revela el software ni su versión", async () => {
    const respuesta = await send(server, { body: LISTAR, headers: MODERNO });

    expect(respuesta.headers.get("server")).toBeNull();
    expect(respuesta.headers.get("x-powered-by")).toBeNull();
  });
});

describe("clientes 2025-11-25 (legacy)", () => {
  it("siguen aceptados de forma explícita, porque mcp-remote@0.16.4 habla esa versión", async () => {
    const respuesta = await send(server, { body: LEGACY_INITIALIZE, headers: conToken() });

    expect(respuesta.status).toBe(200);
  });

  it("su respuesta en streaming conserva su política y añade no-store", async () => {
    const respuesta = await send(server, { body: LEGACY_INITIALIZE, headers: conToken() });

    expect(respuesta.headers.get("cache-control")).toBe("no-cache, no-transform, no-store");
  });
});
