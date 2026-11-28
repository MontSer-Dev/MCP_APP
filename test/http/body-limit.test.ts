// Parte 6, C6 (S2.6): «Abuso: [...] cuerpo demasiado grande -> 413.» Límite configurable con MAX_BODY_BYTES
// (por defecto 64 KB, decisión D-2). Se comprueba la cabecera Content-Length y también el cuerpo enviado
// por trozos sin ella, que es la forma de saltarse una comprobación que solo mire la cabecera (AM-08).
import type { TaskServer } from "../../src/mcp/tool-scopes.ts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { JSON_HEADERS, send } from "../characterization/mcp-use/harness.ts";
import { conToken, entornoOAuthDePrueba } from "../auth/protected-server.ts";

const LIMITE = 64 * 1024;
let server: TaskServer;

beforeAll(async () => {
  vi.stubEnv("MAX_BODY_BYTES", undefined);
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

const MODERNO = {
  "mcp-protocol-version": "2026-07-28",
  "mcp-method": "tools/list",
  ...conToken(),
};

// Una petición tools/list válida rellenada hasta ocupar exactamente `bytes` bytes.
function listarDeTamaño(bytes: number): string {
  const base = (relleno: string) =>
    JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: {
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientCapabilities": {},
          relleno,
        },
      },
    });
  const cuerpo = base("x".repeat(bytes - base("").length));
  expect(Buffer.byteLength(cuerpo)).toBe(bytes);
  return cuerpo;
}

const DEMASIADO_GRANDE = {
  jsonrpc: "2.0",
  id: null,
  error: { code: -32000, message: "Solicitud demasiado grande." },
};

describe("límite de tamaño del cuerpo", () => {
  it("acepta un cuerpo justo en el límite", async () => {
    const respuesta = await send(server, { body: listarDeTamaño(LIMITE), headers: MODERNO });

    expect(respuesta.status).toBe(200);
  });

  it("rechaza con 413 y un mensaje genérico un cuerpo de un byte más", async () => {
    const respuesta = await send(server, { body: listarDeTamaño(LIMITE + 1), headers: MODERNO });

    expect(respuesta.status).toBe(413);
    expect(JSON.parse(respuesta.body)).toEqual(DEMASIADO_GRANDE);
  });

  it("rechaza con 413 un cuerpo grande enviado por trozos, sin Content-Length", async () => {
    const bytes = new TextEncoder().encode(listarDeTamaño(LIMITE + 1));
    let posicion = 0;
    const flujo = new ReadableStream<Uint8Array>({
      pull(controlador) {
        if (posicion >= bytes.byteLength) controlador.close();
        else {
          controlador.enqueue(bytes.slice(posicion, posicion + 8 * 1024));
          posicion += 8 * 1024;
        }
      },
    });

    const respuesta = await server.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: { host: "localhost", ...JSON_HEADERS, ...MODERNO },
        body: flujo,
        duplex: "half",
      } as RequestInit),
    );

    expect(respuesta.status).toBe(413);
    expect(await respuesta.json()).toEqual(DEMASIADO_GRANDE);
  });

  it("con Content-Length mayor que el límite, 413 sin llegar a leer el cuerpo", async () => {
    const respuesta = await send(server, {
      body: listarDeTamaño(LIMITE + 1),
      headers: { ...MODERNO, "content-length": String(LIMITE + 1) },
    });

    expect(respuesta.status).toBe(413);
    expect(JSON.parse(respuesta.body)).toEqual(DEMASIADO_GRANDE);
  });

  // Caracterización: mcp-use lee antes una copia del cuerpo con su propio tope de 4 MB, así que ninguna
  // petición al endpoint MCP obliga a guardar en memoria más que eso, aunque falle nuestro límite.
  it("por encima de 4 MB corta antes la propia lectura de mcp-use, también con 413", async () => {
    const respuesta = await send(server, {
      body: listarDeTamaño(4 * 1024 * 1024 + 1),
      headers: MODERNO,
    });

    expect(respuesta.status).toBe(413);
  });
});
