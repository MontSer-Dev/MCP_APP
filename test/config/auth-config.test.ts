// Parte 7, C1 (S1, S6): el servidor conoce su emisor, sus claves públicas y su propia URL de recurso por
// configuración validada con Zod. No hay valores por defecto: sin estas variables el servidor no arranca,
// y el error nombra la variable sin repetir el valor recibido.
import { describe, expect, it } from "vitest";
import { loadAuthConfig } from "../../src/config/auth-config.ts";

const VALIDA = {
  OAUTH_ISSUER: "http://localhost:8180/realms/mcp-app-dev",
  OAUTH_JWKS_URL: "http://keycloak:8180/realms/mcp-app-dev/protocol/openid-connect/certs",
  MCP_RESOURCE_URL: "http://localhost:3000/mcp",
};

describe("configuración de la autenticación", () => {
  it("acepta el emisor, la URL de las claves y la URL del recurso", () => {
    expect(loadAuthConfig(VALIDA)).toEqual({
      issuer: "http://localhost:8180/realms/mcp-app-dev",
      jwksUrl: new URL("http://keycloak:8180/realms/mcp-app-dev/protocol/openid-connect/certs"),
      resource: "http://localhost:3000/mcp",
    });
  });

  it.each(["OAUTH_ISSUER", "OAUTH_JWKS_URL", "MCP_RESOURCE_URL"] as const)(
    "sin %s no arranca",
    (variable) => {
      const env: Record<string, string | undefined> = { ...VALIDA, [variable]: undefined };
      expect(() => loadAuthConfig(env)).toThrow(`El servidor no está configurado: ${variable}.`);
    },
  );

  it.each([
    ["OAUTH_ISSUER", "no-es-una-url"],
    ["OAUTH_ISSUER", "ftp://localhost:8180/realms/mcp-app-dev"],
    ["OAUTH_ISSUER", "http://localhost:8180/realms/mcp-app-dev/"],
    ["OAUTH_ISSUER", "http://localhost:8180/realms/mcp-app-dev?x=1"],
    ["OAUTH_JWKS_URL", "keycloak/certs"],
    ["OAUTH_JWKS_URL", "http://usuario:clave@keycloak:8180/certs"],
    ["MCP_RESOURCE_URL", "http://localhost:3000/mcp#fragmento"],
    ["MCP_RESOURCE_URL", "file:///mcp"],
  ] as const)("rechaza %s = %s sin repetir el valor", (variable, valor) => {
    const intento = () => loadAuthConfig({ ...VALIDA, [variable]: valor });
    expect(intento).toThrow(`El servidor no está configurado: ${variable}.`);
    expect(intento).not.toThrow(valor);
  });

  // Parte 7, C7 (S3.7): con MCP_USE_OAUTH_DEBUG, mcp-use escribe en la consola el contenido decodificado de
  // cada token rechazado. mcp-use la activa con cualquier valor no vacío, incluso "0".
  it.each(["1", "true", "0"])("con MCP_USE_OAUTH_DEBUG=%s no arranca", (valor) => {
    expect(() => loadAuthConfig({ ...VALIDA, MCP_USE_OAUTH_DEBUG: valor })).toThrow(
      "El servidor no está configurado: MCP_USE_OAUTH_DEBUG.",
    );
  });

  it("con MCP_USE_OAUTH_DEBUG vacía arranca, porque mcp-use no la activa", () => {
    expect(loadAuthConfig({ ...VALIDA, MCP_USE_OAUTH_DEBUG: "" }).issuer).toBe(VALIDA.OAUTH_ISSUER);
  });
});
