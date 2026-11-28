// Verificación del id_token del inicio de sesión en el navegador para la descarga del informe (cierre de la Parte 13).
// Es la pieza que dice QUIÉN es la persona que abre el enlace: firma RS256 con las claves del emisor, `iss`, `aud`
// (el cliente de descargas, no el recurso MCP), caducidad, `sub` y que el `nonce` sea el de este inicio de sesión.
// Datos sintéticos; el emisor de pruebas crea sus propias claves.
import { describe, expect, it } from "vitest";
import { createIdTokenVerifier } from "../../src/auth/id-token-verifier.ts";
import { emisor } from "./protected-server.ts";

const CLIENTE = "mcp-app-descargas";
const NONCE = "nonce-sintetico-0123456789abcdefghijklmnopqrstuvwxyz";
const SUBJECT = "sub-sintetico-pepe";

function verificador() {
  return createIdTokenVerifier({
    issuer: emisor.issuer,
    jwksUrl: emisor.jwksUrl,
    clientId: CLIENTE,
  });
}

function idToken(extra: Record<string, unknown> = {}, firma?: Parameters<typeof emisor.firmar>[1]) {
  const ahora = Math.floor(Date.now() / 1000);
  return emisor.firmar(
    {
      iss: emisor.issuer,
      aud: CLIENTE,
      azp: CLIENTE,
      sub: SUBJECT,
      nonce: NONCE,
      iat: ahora,
      exp: ahora + 300,
      ...extra,
    },
    firma,
  );
}

const esperado = { nonce: NONCE, clientId: CLIENTE };

describe("verificador del id_token de la descarga", () => {
  it("acepta un id_token válido y devuelve emisor y subject, nada más", async () => {
    const identidad = await verificador()(idToken(), esperado);

    expect(identidad).toEqual({ issuer: emisor.issuer, subject: SUBJECT });
  });

  it.each([
    ["sin nonce", { nonce: undefined }],
    ["con otro nonce", { nonce: "otro-nonce-sintetico" }],
    ["de otro emisor", { iss: "https://otro.example.invalid/realms/x" }],
    ["para otro cliente", { aud: "otro-cliente", azp: "otro-cliente" }],
    [
      "para el recurso MCP en vez del cliente",
      { aud: "http://localhost:3000/mcp", azp: undefined },
    ],
    ["caducado", { exp: Math.floor(Date.now() / 1000) - 60 }],
    ["sin caducidad", { exp: undefined }],
    ["sin subject", { sub: undefined }],
    ["con subject vacío", { sub: "" }],
  ])("rechaza un id_token %s", async (_caso, extra) => {
    await expect(verificador()(idToken(extra), esperado)).rejects.toThrow();
  });

  it.each(["otra-clave", "none", "hs256-con-clave-publica", "es256"] as const)(
    "rechaza un id_token con firma %s",
    async (firma) => {
      await expect(verificador()(idToken({}, firma), esperado)).rejects.toThrow();
    },
  );

  it("rechaza el cliente esperado distinto del configurado", async () => {
    await expect(
      verificador()(idToken(), { nonce: NONCE, clientId: "otro-cliente" }),
    ).rejects.toThrow();
  });

  it("rechaza texto que no es un token sin repetirlo en el error", async () => {
    const intento = verificador()("esto-no-es-un-token", esperado);

    await expect(intento).rejects.toThrow();
    await intento.catch((error: unknown) => {
      expect(String(error)).not.toContain("esto-no-es-un-token");
    });
  });
});
