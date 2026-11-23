// Parte 7, C1–C3 (S3.1–S3.3, S6, S7): el servidor es un recurso protegido OAuth. Sin token responde 401
// y señala sus metadatos; los metadatos nombran al emisor; y cualquier token que no sea auténtico, vigente,
// del emisor configurado, para este recurso y firmado con RS256 recibe 401. Claves y datos, sintéticos.
import { MCPServer } from "mcp-use";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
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
    ["que no es un JWT", () => "no-es-un-token"],
  ])("rechaza un token %s con 401", async (_caso, token) => {
    const respuesta = await llamarPing(token());

    expect(respuesta.status).toBe(401);
    // Parte 8, A5 (aviso 2 del verificador de la PR B): el mismo mensaje genérico para todos los motivos,
    // en el cuerpo y en WWW-Authenticate. El motivo concreto queda solo en el registro interno.
    expect(respuesta.message).toEqual({
      error: "invalid_token",
      error_description: "Invalid access token",
    });
    expect(respuesta.headers.get("www-authenticate")).toContain(
      'error="invalid_token", error_description="Invalid access token"',
    );
  });

  // Residuo conocido (Parte 8, A5): un sub vacío pasa el verificador (jose solo exige que exista) y lo
  // rechaza después mcp-use al traducir la identidad (mapAuthInfo, validación Zod de C5), con su propio
  // mensaje fijo. Unificarlo exigiría importar su clase de error (dependencia indirecta). El mensaje es
  // constante y no contiene datos del token.
  it("rechaza un token con sub vacío con 401 y un mensaje fijo, sin datos del token", async () => {
    const token = emisor.firmar(emisor.datos({ sub: "" }));

    const respuesta = await llamarPing(token);

    expect(respuesta.status).toBe(401);
    expect(respuesta.message).toEqual({
      error: "invalid_token",
      error_description: "Token identity mapping failed",
    });
  });
});

// Parte 8, A5: el motivo concreto del rechazo va al registro interno (salida de errores), sin el token.
describe("A5: motivo del rechazo en el registro interno", () => {
  it("registra el motivo de un token de otro emisor y nunca el token", async () => {
    const escrito: string[] = [];
    const espia = vi.spyOn(process.stderr, "write").mockImplementation((trozo) => {
      escrito.push(String(trozo));
      return true;
    });
    const token = emisor.firmar(emisor.datos({ iss: "http://localhost:1/realms/x" }));
    try {
      await llamarPing(token);
    } finally {
      espia.mockRestore();
    }

    const registro = escrito.join("");
    expect(registro).toContain('"evento":"token_rechazado"');
    expect(registro).toContain('"codigo":"invalid_token"');
    expect(registro).toContain('"motivo":"unexpected \\"iss\\" claim value"');
    expect(registro).not.toContain(token);
    expect(registro).not.toContain(token.split(".")[1]);
  });
});
