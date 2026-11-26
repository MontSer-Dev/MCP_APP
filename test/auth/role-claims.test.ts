// Origen del rol (ADR-005, S3): sale SOLO de `realm_access.roles` de un token ya verificado. Sin rol
// conocido, o con más de uno, no hay rol y la autorización deniega. Un `role` o `roles` suelto en el token
// no cuenta, y tampoco ninguna otra fuente (CLAUDE.md: la identidad sale del contexto autenticado).
import { describe, expect, it } from "vitest";
import { roleFromClaims } from "../../src/auth/caller-role.ts";

describe("rol a partir del token", () => {
  it.each(["tecnico", "responsable", "administracion", "direccion"] as const)(
    "reconoce el rol %s",
    (role) => {
      expect(roleFromClaims({ realm_access: { roles: [role] } })).toBe(role);
    },
  );

  it("ignora los roles que no son de la aplicación", () => {
    expect(
      roleFromClaims({
        realm_access: { roles: ["offline_access", "uma_authorization", "tecnico"] },
      }),
    ).toBe("tecnico");
  });

  it("no hay rol si el token no trae ninguno conocido", () => {
    expect(roleFromClaims({ realm_access: { roles: ["offline_access"] } })).toBeNull();
    expect(roleFromClaims({ realm_access: { roles: [] } })).toBeNull();
  });

  it("no hay rol si el token trae más de uno conocido", () => {
    expect(roleFromClaims({ realm_access: { roles: ["tecnico", "administracion"] } })).toBeNull();
  });

  it("no hay rol si el nombre no coincide exactamente", () => {
    expect(roleFromClaims({ realm_access: { roles: ["Administracion"] } })).toBeNull();
  });

  it.each([
    ["sin realm_access", {}],
    ["realm_access no es un objeto", { realm_access: "administracion" }],
    ["roles no es una lista", { realm_access: { roles: "administracion" } }],
    ["la lista trae valores que no son texto", { realm_access: { roles: [1, null, {}] } }],
    ["el payload no es un objeto", "administracion"],
    ["el payload es nulo", null],
  ])("no hay rol: %s", (_caso, payload) => {
    expect(roleFromClaims(payload)).toBeNull();
  });

  it("un `role` o `roles` fuera de realm_access no concede nada", () => {
    expect(roleFromClaims({ role: "administracion", roles: ["administracion"] })).toBeNull();
    expect(roleFromClaims({ resource_access: { app: { roles: ["administracion"] } } })).toBeNull();
  });
});
