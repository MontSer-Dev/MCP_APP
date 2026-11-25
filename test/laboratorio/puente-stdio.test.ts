// Parte 9, C1: puente stdio de los servidores del laboratorio. Claude Desktop los arranca como procesos y
// habla JSON-RPC por la entrada y la salida estándar (una línea por mensaje). mcp-use 2.12.3 solo sirve por
// HTTP (MCPServer.fetch / listen), así que el puente pasa cada línea a server.fetch en el mismo proceso: sin
// puerto y sin red.
import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { createLabServer } from "../../laboratorio/servidores/iniciar.ts";
import { createStdioBridge, serveStdio } from "../../laboratorio/servidores/stdio-bridge.ts";

const VERSION = "2025-06-18";

const INITIALIZE = JSON.stringify({
  jsonrpc: "2.0",
  id: 0,
  method: "initialize",
  params: {
    protocolVersion: VERSION,
    capabilities: {},
    clientInfo: { name: "laboratorio", version: "0.0.0" },
  },
});

const linea = (mensaje: Record<string, unknown>): string =>
  JSON.stringify({ jsonrpc: "2.0", ...mensaje });

function unico(lineas: readonly string[]): Record<string, unknown> {
  expect(lineas).toHaveLength(1);
  const [primera = ""] = lineas;
  expect(primera).not.toContain("\n");
  return JSON.parse(primera) as Record<string, unknown>;
}

describe("puente stdio: una conversación completa de un cliente anterior a 2026", () => {
  it("inicializa, ignora la notificación, lista y llama herramientas", async () => {
    const bridge = createStdioBridge(createLabServer("externo"));

    const inicio = unico(await bridge.handle(INITIALIZE));
    const notificacion = await bridge.handle(linea({ method: "notifications/initialized" }));
    const lista = unico(await bridge.handle(linea({ id: 1, method: "tools/list", params: {} })));
    const llamada = unico(
      await bridge.handle(
        linea({
          id: 2,
          method: "tools/call",
          params: { name: "comprobar_sincronizacion", arguments: {} },
        }),
      ),
    );

    expect(inicio).toMatchObject({ id: 0, result: { protocolVersion: VERSION } });
    expect(notificacion).toEqual([]);
    expect(lista).toMatchObject({ id: 1, result: { tools: expect.any(Array) as unknown } });
    expect(llamada).toMatchObject({ id: 2, result: { content: [{ type: "text" }] } });
  });

  it("responde a una línea que no es JSON con un error de análisis (-32700)", async () => {
    const bridge = createStdioBridge(createLabServer("metadatos"));

    expect(unico(await bridge.handle("esto no es json"))).toMatchObject({
      id: null,
      error: { code: -32700 },
    });
  });

  it("ignora las líneas vacías", async () => {
    const bridge = createStdioBridge(createLabServer("metadatos"));

    expect(await bridge.handle("   ")).toEqual([]);
  });
});

describe("puente stdio: flujos de entrada y salida", () => {
  it("lee líneas de la entrada y escribe una línea JSON por respuesta, en orden", async () => {
    const entrada = new PassThrough();
    const salida = new PassThrough();
    let escrito = "";
    salida.on("data", (chunk: Buffer) => (escrito += chunk.toString()));

    const terminado = serveStdio(createLabServer("externo"), entrada, salida);
    entrada.write(`${INITIALIZE}\n`);
    entrada.write(`${linea({ id: 1, method: "tools/list", params: {} })}\n`);
    entrada.end();
    await terminado;

    const ids = escrito
      .trim()
      .split("\n")
      .map((texto) => (JSON.parse(texto) as { id: unknown }).id);
    expect(ids).toEqual([0, 1]);
  });
});

describe("arranque: elegir el servidor del laboratorio", () => {
  it("crea el servidor externo o el de metadatos según el nombre", () => {
    expect(createLabServer("externo")).toBeDefined();
    expect(createLabServer("metadatos")).toBeDefined();
  });

  it("rechaza un nombre desconocido", () => {
    expect(() => createLabServer("produccion")).toThrow(
      "Servidor de laboratorio desconocido. Usa «externo» o «metadatos».",
    );
  });
});
