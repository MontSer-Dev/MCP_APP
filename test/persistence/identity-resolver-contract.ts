// Contrato común de la traducción de identidad (Parte 7, C5; S6; decisión D-2): (emisor, sub) → identificador
// interno. Lo cumplen la versión en memoria y la de PostgreSQL. Datos sintéticos.
import { describe, expect, it } from "vitest";
import type { IdentityResolver } from "../../src/auth/identity-resolver.ts";

const EMISOR = "http://localhost:8180/realms/prueba";
const OTRO_EMISOR = "http://localhost:8181/realms/prueba";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function identityResolverContract(
  nuevo: () => IdentityResolver | Promise<IdentityResolver>,
) {
  describe("contrato de la traducción de identidad", () => {
    it("da de alta una identidad nueva con un identificador interno aleatorio (UUID v4)", async () => {
      const resolver = await nuevo();

      expect(await resolver.resolve({ issuer: EMISOR, subject: "sintetico-1" })).toMatch(UUID);
    });

    it("devuelve siempre el mismo identificador para la misma tupla", async () => {
      const resolver = await nuevo();
      const primero = await resolver.resolve({ issuer: EMISOR, subject: "sintetico-1" });

      expect(await resolver.resolve({ issuer: EMISOR, subject: "sintetico-1" })).toBe(primero);
    });

    it("da identificadores distintos a subjects distintos del mismo emisor", async () => {
      const resolver = await nuevo();

      const uno = await resolver.resolve({ issuer: EMISOR, subject: "sintetico-1" });
      const otro = await resolver.resolve({ issuer: EMISOR, subject: "sintetico-2" });

      expect(uno).not.toBe(otro);
    });

    it("el mismo subject de otro emisor es otra persona", async () => {
      const resolver = await nuevo();

      const uno = await resolver.resolve({ issuer: EMISOR, subject: "sintetico-1" });
      const otro = await resolver.resolve({ issuer: OTRO_EMISOR, subject: "sintetico-1" });

      expect(uno).not.toBe(otro);
    });

    it("dos primeros accesos simultáneos de la misma tupla obtienen el mismo identificador", async () => {
      const resolver = await nuevo();
      const tupla = { issuer: EMISOR, subject: "sintetico-3" };

      const ids = await Promise.all([resolver.resolve(tupla), resolver.resolve(tupla)]);

      expect(ids[0]).toBe(ids[1]);
    });
  });
}
