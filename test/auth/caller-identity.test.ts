// Parte 7, C5 (S3.5: «La identidad sale del campo sub del token»; S6: identidad por (issuer, subject)). Los
// datos ya vienen de un token verificado; aun así se validan con Zod antes de usarlos como identidad.
import { describe, expect, it } from "vitest";
import { toCallerIdentity } from "../../src/auth/caller-identity.ts";

const EMISOR = "http://localhost:8180/realms/mcp-app-dev";

describe("identidad de quien llama", () => {
  it("es la tupla (emisor, sub) y no copia nada más del token", () => {
    expect(
      toCallerIdentity({
        iss: EMISOR,
        sub: "a1b2c3",
        email: "x@example.invalid",
        scope: "tareas:leer",
      }),
    ).toEqual({ issuer: EMISOR, subject: "a1b2c3" });
  });

  it.each([
    ["sin sub", { iss: EMISOR }],
    ["con sub vacío", { iss: EMISOR, sub: "" }],
    ["con sub numérico", { iss: EMISOR, sub: 42 }],
    ["con espacios en sub", { iss: EMISOR, sub: "a b" }],
    ["con un carácter de control en sub", { iss: EMISOR, sub: "a\u0000b" }],
    ["con sub de más de 255 caracteres", { iss: EMISOR, sub: "a".repeat(256) }],
    ["sin emisor", { sub: "a1b2c3" }],
    ["sin datos", undefined],
  ])("se rechaza %s", (_caso, datos) => {
    expect(() => toCallerIdentity(datos)).toThrow();
  });

  it("admite un sub de exactamente 255 caracteres visibles", () => {
    expect(toCallerIdentity({ iss: EMISOR, sub: "a".repeat(255) }).subject).toHaveLength(255);
  });
});
