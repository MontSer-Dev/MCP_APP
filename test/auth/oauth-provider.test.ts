// Parte 7, C1–C3 (S3.1–S3.3, S6, S7): el servidor es un recurso protegido OAuth. Sin token responde 401
// y señala sus metadatos; los metadatos nombran al emisor; y cualquier token que no sea auténtico, vigente,
// del emisor configurado, para este recurso y firmado con RS256 recibe 401. Claves y datos, sintéticos.
import { MCPServer } from "mcp-use";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createOAuthProvider } from "../../src/auth/oauth-provider.ts";
import { callModern, send, SERVER_INFO } from "../characterization/mcp-use/harness.ts";
import { arrancarEmisor, type EmisorDePrueba, METADATOS, RECURSO } from "./test-issuer.ts";

let emisor: EmisorDePrueba;

beforeAll(async () => {
  emisor = await arrancarEmisor();
});

afterAll(async () => {
  await emisor.cerrar();
});

function servidorProtegido() {
  const server = new MCPServer({
    ...SERVER_INFO,
    oauth: createOAuthProvider({
      issuer: emisor.issuer,
      jwksUrl: emisor.jwksUrl,
      resource: RECURSO,
    }),
  });
  server.tool({ name: "ping" }, () => ({ content: [{ type: "text", text: "pong" }] }));
  return server;
}

const llamarPing = (bearer?: string) =>
  callModern(
    servidorProtegido(),
    "tools/call",
    { name: "ping", arguments: {} },
    "ping",
    bearer === undefined ? {} : { authorization: `Bearer ${bearer}` },
  );

describe("C1: sin token", () => {
  it("responde 401 con WWW-Authenticate que apunta a los metadatos del recurso protegido", async () => {
    const respuesta = await llamarPing();

    expect(respuesta.status).toBe(401);
    expect(respuesta.headers.get("www-authenticate")).toContain(`resource_metadata="${METADATOS}"`);
    // AUTH-001: «401; sin cuerpo de datos». La respuesta no lleva resultado JSON-RPC.
    expect(respuesta.message).not.toHaveProperty("result");
  });
});

describe("C2: metadatos del recurso protegido", () => {
  it("nombran el recurso, el emisor y los scopes de tareas", async () => {
    const respuesta = await send(servidorProtegido(), {
      method: "GET",
      path: "/.well-known/oauth-protected-resource/mcp",
    });

    expect(respuesta.status).toBe(200);
    expect(JSON.parse(respuesta.body)).toEqual({
      resource: RECURSO,
      authorization_servers: [emisor.issuer],
      scopes_supported: ["tareas:leer", "tareas:escribir"],
    });
  });
});

describe("C3: validación completa del token", () => {
  it("control positivo: acepta un token auténtico, vigente, del emisor y para este recurso", async () => {
    const respuesta = await llamarPing(emisor.firmar(emisor.datos()));

    expect(respuesta.status).toBe(200);
    expect(respuesta.message).toMatchObject({ result: { content: [{ text: "pong" }] } });
  });

  const ahora = () => Math.floor(Date.now() / 1000);

  it.each([
    ["firmado con otra clave", () => emisor.firmar(emisor.datos(), "otra-clave")],
    ["caducado", () => emisor.firmar(emisor.datos({ exp: ahora() - 10 }))],
    ["sin exp", () => emisor.firmar(emisor.datos({ exp: undefined }))],
    ["aún no válido (nbf futuro)", () => emisor.firmar(emisor.datos({ nbf: ahora() + 120 }))],
    ["de otro emisor", () => emisor.firmar(emisor.datos({ iss: "http://localhost:1/realms/x" }))],
    [
      "para otro destinatario",
      () => emisor.firmar(emisor.datos({ aud: "http://localhost:4000/mcp" })),
    ],
    ["sin destinatario", () => emisor.firmar(emisor.datos({ aud: undefined }))],
    // Aviso 1 del verificador de la PR B: mcp-use mira `resource` en lugar de `aud` si el token lo trae.
    [
      "para otro destinatario aunque su resource coincida",
      () => emisor.firmar(emisor.datos({ aud: "account", resource: RECURSO })),
    ],
    ["con alg none", () => emisor.firmar(emisor.datos(), "none")],
    ["HS256 con la clave pública", () => emisor.firmar(emisor.datos(), "hs256-con-clave-publica")],
    ["ES256 auténtico (algoritmo no permitido)", () => emisor.firmar(emisor.datos(), "es256")],
    ["sin sub", () => emisor.firmar(emisor.datos({ sub: undefined }))],
    ["con sub vacío", () => emisor.firmar(emisor.datos({ sub: "" }))],
    ["que no es un JWT", () => "no-es-un-token"],
  ])("rechaza un token %s con 401", async (_caso, token) => {
    const respuesta = await llamarPing(token());

    expect(respuesta.status).toBe(401);
    expect(respuesta.message).toMatchObject({ error: "invalid_token" });
  });
});
