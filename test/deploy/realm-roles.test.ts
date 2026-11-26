// Roles de la Parte 10 en el realm de producción local (ADR-005): cuatro roles de realm, el rol viaja en el
// token de acceso como `realm_access.roles` y los dos usuarios ficticios solo tienen `tecnico`. Sin estos
// roles en el token la autorización deniega todo (un rol por persona; sin rol, no hay acceso).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface Mapper {
  name: string;
  protocolMapper: string;
  config: Record<string, string>;
}
interface Realm {
  roles?: { realm?: { name: string }[] };
  clientScopes: { name: string; protocolMappers?: Mapper[] }[];
  clients: { clientId: string; fullScopeAllowed: boolean }[];
  scopeMappings?: { client?: string; clientScope?: string; roles: string[] }[];
  users: { username: string; realmRoles?: string[] }[];
}

const ROLES = ["tecnico", "responsable", "administracion", "direccion"];

// Producción local y desarrollo (.devcontainer) deben dar los mismos roles; cambia solo el id del cliente.
const REALMS = [
  {
    entorno: "producción local",
    ruta: "../../deploy/keycloak/realm-mcp-app.json",
    cliente: "mcp-app-cliente",
  },
  {
    entorno: "desarrollo",
    ruta: "../../.devcontainer/keycloak/realm-mcp-app-dev.json",
    cliente: "mcp-app-dev-cliente",
  },
] as const;

describe.each(REALMS)("roles de realm (Parte 10), $entorno", ({ ruta, cliente: clientId }) => {
  const realm = JSON.parse(readFileSync(new URL(ruta, import.meta.url), "utf8")) as Realm;

  it("define exactamente los cuatro roles de la aplicación", () => {
    expect((realm.roles?.realm ?? []).map((r) => r.name)).toEqual(ROLES);
  });

  it("pone los roles de realm en el token de acceso como realm_access.roles, y en ningún otro sitio", () => {
    const basic = realm.clientScopes.find((s) => s.name === "basic");
    const mapper = basic?.protocolMappers?.find(
      (m) => m.protocolMapper === "oidc-usermodel-realm-role-mapper",
    );

    expect(mapper?.config).toMatchObject({
      "claim.name": "realm_access.roles",
      multivalued: "true",
      "access.token.claim": "true",
      "id.token.claim": "false",
      "introspection.token.claim": "true",
      "userinfo.token.claim": "false",
    });
  });

  it("el cliente sigue sin alcance completo y solo ve los cuatro roles de la aplicación", () => {
    const cliente = realm.clients.find((c) => c.clientId === clientId);
    const mapeo = realm.scopeMappings?.find((m) => m.client === clientId);

    expect(cliente?.fullScopeAllowed).toBe(false);
    expect(mapeo?.roles).toEqual(ROLES);
  });

  it("los usuarios ficticios solo tienen el rol tecnico", () => {
    expect(realm.users.map((u) => [u.username, u.realmRoles])).toEqual([
      ["pepe", ["tecnico"]],
      ["luis", ["tecnico"]],
    ]);
  });

  it("ningún usuario del realm tiene un rol que no sea tecnico", () => {
    const otros = realm.users.flatMap((u) => u.realmRoles ?? []).filter((r) => r !== "tecnico");

    expect(otros).toEqual([]);
  });
});
