// Inspección de un token de acceso (Parte 12 cierre, punto 1: roles con tokens reales). La función solo devuelve un
// resumen seguro: nunca el `sub`, el correo, el nombre ni el propio token (S5 de privacidad, D5).
import { describe, expect, it } from "vitest";
import { decodeJwt, summarizeAccessToken } from "../../src/auth/token-inspection.ts";

const SUBJECT = "c4a7e1d2-5b3f-4a96-8d10-7e2f9b6c3a58";
const EMAIL = "persona.sintetica@example.com";
const NAME = "Persona Sintetica";

function payload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    iss: "http://localhost:8180/realms/mcp-app-dev",
    aud: "http://localhost:3000/mcp",
    azp: "mcp-app-dev-cliente",
    sub: SUBJECT,
    email: EMAIL,
    name: NAME,
    sid: "sesion-sintetica",
    iat: 1_800_000_000,
    exp: 1_800_000_300,
    scope: "tareas:leer tareas:escribir",
    realm_access: { roles: ["administracion", "offline_access"] },
    ...overrides,
  };
}

const token = (claims: unknown): string => {
  const part = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "RS256", typ: "JWT" })}.${part(claims)}.firma`;
};

describe("summarizeAccessToken", () => {
  it("interpreta el rol como lo hace el servidor y resume los datos de seguridad", () => {
    const resumen = summarizeAccessToken(payload());

    expect(resumen).toMatchObject({
      issuer: "http://localhost:8180/realms/mcp-app-dev",
      audience: ["http://localhost:3000/mcp"],
      authorizedParty: "mcp-app-dev-cliente",
      lifespanSeconds: 300,
      scopes: ["tareas:leer", "tareas:escribir"],
      realmRoles: ["administracion", "offline_access"],
      appRoles: ["administracion"],
      interpretedRole: "administracion",
      hasSessionId: true,
    });
  });

  it("sin realm_access no hay rol: la aplicación denegaría todo", () => {
    const resumen = summarizeAccessToken(payload({ realm_access: undefined }));

    expect(resumen.realmRoles).toEqual([]);
    expect(resumen.appRoles).toEqual([]);
    expect(resumen.interpretedRole).toBeNull();
  });

  it("con dos roles de la aplicación no hay rol", () => {
    const resumen = summarizeAccessToken(
      payload({ realm_access: { roles: ["tecnico", "responsable"] } }),
    );

    expect(resumen.appRoles).toEqual(["tecnico", "responsable"]);
    expect(resumen.interpretedRole).toBeNull();
  });

  it("acepta el destinatario como lista y los scopes ausentes", () => {
    const resumen = summarizeAccessToken(
      payload({ aud: ["http://localhost:3000/mcp", "otro"], scope: undefined, sid: undefined }),
    );

    expect(resumen.audience).toEqual(["http://localhost:3000/mcp", "otro"]);
    expect(resumen.scopes).toEqual([]);
    expect(resumen.hasSessionId).toBe(false);
  });

  it("nunca incluye el sub, el correo ni el nombre: solo los NOMBRES de las claves", () => {
    const resumen = summarizeAccessToken(payload());
    const texto = JSON.stringify(resumen);

    expect(texto).not.toContain(SUBJECT);
    expect(texto).not.toContain(EMAIL);
    expect(texto).not.toContain(NAME);
    expect(resumen.claimNames).toContain("email");
    expect(resumen.claimNames).toEqual([...resumen.claimNames].sort());
  });

  it("sin iat o exp no inventa una duración", () => {
    expect(summarizeAccessToken(payload({ iat: undefined })).lifespanSeconds).toBeNull();
  });
});

describe("decodeJwt", () => {
  it("devuelve el contenido de un token con tres partes", () => {
    expect(decodeJwt(token({ a: 1 }))).toEqual({ a: 1 });
  });

  it.each([
    "",
    "una.dos",
    "a.b.c.d",
    "!!!.!!!.!!!",
    `x.${Buffer.from("no json").toString("base64url")}.y`,
  ])("rechaza un texto que no es un token sin repetirlo: %s", (texto) => {
    expect(() => decodeJwt(texto)).toThrow("El texto no es un token válido.");
  });
});
