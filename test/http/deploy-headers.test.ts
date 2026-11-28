// Parte 8, B2 (S8; ASVS 14.4.2, 14.4.3 y 14.4.7 pendientes de la Parte 6; RP-1 de la Parte 4).
// - El servidor no sirve páginas HTML: el widget lo pinta el host en su propio iframe. Aun así, nada de lo que
//   responde se puede incrustar ni ejecutar como página: CSP «default-src 'none'; frame-ancestors 'none'».
// - Las respuestas JSON de la API llevan Content-Disposition: attachment, para que un navegador nunca las
//   trate como página. El streaming y los recursos del widget no.
// - La CSP que el servidor declara para el widget no lleva en producción lo que añade el modo de desarrollo
//   ('unsafe-eval' y el WebSocket de recarga en caliente).
import type { TaskServer } from "../../src/mcp/tool-scopes.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { callModern, LEGACY_INITIALIZE, send } from "../characterization/mcp-use/harness.ts";
import { conToken, entornoOAuthDePrueba } from "../auth/protected-server.ts";

const CSP_API = "default-src 'none'; frame-ancestors 'none'";
const VISTA = "ui://views/lista-tareas.html";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function arrancar(env: Record<string, string> = {}): Promise<TaskServer> {
  entornoOAuthDePrueba();
  for (const [clave, valor] of Object.entries(env)) vi.stubEnv(clave, valor);
  vi.resetModules();
  const servidor = (await import("../../index.ts")).default;
  servidor.__primeViews({
    "lista-tareas": { kind: "inline", js: "", css: "" },
    "mi-trabajo": { kind: "inline", js: "", css: "" },
    "mi-equipo": { kind: "inline", js: "", css: "" },
    "informe-mensual": { kind: "inline", js: "", css: "" },
    "resumen-tareas": { kind: "inline", js: "", css: "" },
  });
  return servidor;
}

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

describe("B2: cabeceras de las respuestas del servidor", () => {
  it("una respuesta JSON de la API no se puede incrustar ni tratar como página", async () => {
    const respuesta = await send(await arrancar(), { body: LISTAR, headers: MODERNO });

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("content-type")).toMatch(/^application\/json/);
    expect(respuesta.headers.get("content-security-policy")).toBe(CSP_API);
    expect(respuesta.headers.get("content-disposition")).toBe('attachment; filename="api.json"');
  });

  it("una respuesta que no es JSON lleva la CSP, pero no Content-Disposition", async () => {
    const respuesta = await send(await arrancar(), { method: "GET", path: "/" });

    expect(respuesta.status).toBe(404);
    expect(respuesta.headers.get("content-security-policy")).toBe(CSP_API);
    expect(respuesta.headers.get("content-disposition")).toBeNull();
  });

  it("el streaming conserva su tipo y no lleva Content-Disposition", async () => {
    const respuesta = await send(await arrancar(), {
      body: LEGACY_INITIALIZE,
      headers: conToken(),
    });

    expect(respuesta.headers.get("content-type")).toMatch(/^text\/event-stream/);
    expect(respuesta.headers.get("content-disposition")).toBeNull();
  });
});

describe("B2: CSP del widget en producción", () => {
  const cspDelWidget = async (servidor: TaskServer): Promise<string> => {
    const { message } = await callModern(
      servidor,
      "resources/read",
      { uri: VISTA },
      VISTA,
      conToken(),
    );
    return JSON.stringify(message);
  };

  // mcp-use añade 'unsafe-eval' y el WebSocket solo con la recarga en caliente del servidor de desarrollo
  // (`mcp-use dev`, opción hmrWs; comprobado en index-node.js, L13); NODE_ENV no lo decide dentro del
  // proceso. Esta prueba fija que nuestra composición no los añade por su cuenta; que la imagen arranque con
  // `mcp-use start` y no con `dev` lo fija la prueba del Dockerfile. Sin NODE_ENV=production: en producción
  // el servidor exige PostgreSQL y un emisor https (C2), y esta prueba usa el emisor de pruebas.
  it("nuestra composición no añade 'unsafe-eval' ni el WebSocket de desarrollo", async () => {
    const csp = await cspDelWidget(await arrancar());

    expect(csp).toContain('"csp"');
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/wss?:\/\//);
  });
});
