// Parte 7, C8: redirecciones del cliente de desarrollo del realm. mcp-remote 0.16.4 envía la vuelta como
// http://127.0.0.1:<puerto>/oauth/callback (comprobado en la prueba manual, L21), y Keycloak compara la
// dirección exacta: con «localhost» responde «Invalid parameter: redirect_uri».
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface Realm {
  clients: { clientId: string; redirectUris: string[] }[];
}

const realm = JSON.parse(
  readFileSync(
    new URL("../../.devcontainer/keycloak/realm-mcp-app-dev.json", import.meta.url),
    "utf8",
  ),
) as Realm;
const cliente = realm.clients.find((c) => c.clientId === "mcp-app-dev-cliente");

describe("C8: redirecciones de mcp-app-dev-cliente", () => {
  it("admite exactamente la vuelta de mcp-remote en 127.0.0.1:3335, sin comodines", () => {
    const vueltas = (cliente?.redirectUris ?? []).filter((uri) => uri.includes(":3335"));

    expect(vueltas).toEqual(["http://127.0.0.1:3335/oauth/callback"]);
  });

  it("mantiene las redirecciones del servidor en el puerto 3000", () => {
    expect(cliente?.redirectUris).toEqual(
      expect.arrayContaining(["http://localhost:3000/*", "http://127.0.0.1:3000/*"]),
    );
  });
});
