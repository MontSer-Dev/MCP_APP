// Parte 9, A3: la prueba de carga midió que las peticiones sin token no gastan el cupo general. mcp-use
// responde el 401 de OAuth antes de los middlewares de `server.use`, donde vive el limitador, así que esas
// peticiones nunca llegan a contarse. Esta prueba fija ese orden: si mcp-use lo cambiara, fallaría.
import { MCPServer } from "mcp-use";
import { createJwtVerifier, oauthCustomProvider } from "mcp-use/oauth";
import { describe, expect, it } from "vitest";
import { registerServerRateLimit } from "../../src/http/rate-limit.ts";
import { callModern, SERVER_INFO } from "../characterization/mcp-use/harness.ts";

// Emisor sin nadie escuchando (mcp-use solo admite HTTP en localhost): sin token, mcp-use rechaza antes
// de consultar sus claves.
const ISSUER = "http://localhost:9";

function servidorProtegido(eventos: Record<string, unknown>[]) {
  const server = new MCPServer({
    ...SERVER_INFO,
    oauth: oauthCustomProvider({
      resource: "http://localhost/mcp",
      createTokenVerifier: (resource) =>
        createJwtVerifier({ issuer: ISSUER, jwksUrl: new URL(`${ISSUER}/jwks`), resource }),
      oauthMetadata: {
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/authorize`,
        token_endpoint: `${ISSUER}/token`,
        response_types_supported: ["code"],
      },
      mapAuthInfo: () => ({ user: { id: "sintetico" }, payload: {}, permissions: [] }),
    }),
  });
  server.tool({ name: "ping" }, () => ({ content: [{ type: "text", text: "pong" }] }));
  // Cupo general de una sola petición por minuto: si las peticiones sin token contaran, la segunda daría 429.
  registerServerRateLimit(server, 1, (evento) => eventos.push(evento));
  return server;
}

describe("A3: las peticiones sin token no gastan el cupo general", () => {
  it("tres peticiones sin token reciben 401, ninguna 429, y no se registra limite_superado", async () => {
    const eventos: Record<string, unknown>[] = [];
    const server = servidorProtegido(eventos);

    const estados: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      const respuesta = await callModern(
        server,
        "tools/call",
        { name: "ping", arguments: {} },
        "ping",
      );
      estados.push(respuesta.status);
    }

    expect(estados).toEqual([401, 401, 401]);
    expect(eventos).toEqual([]);
  });

  it("tres peticiones con un token inválido reciben 401, ninguna 429, y no se registra limite_superado", async () => {
    const eventos: Record<string, unknown>[] = [];
    const server = servidorProtegido(eventos);
    const cabeceras = { authorization: "Bearer no-es-un-jwt" };

    const estados: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      const respuesta = await callModern(
        server,
        "tools/call",
        { name: "ping", arguments: {} },
        "ping",
        cabeceras,
      );
      estados.push(respuesta.status);
    }

    expect(estados).toEqual([401, 401, 401]);
    expect(eventos).toEqual([]);
  });
});
