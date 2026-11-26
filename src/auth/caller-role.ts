// Rol de quien llama (Parte 10, ADR-005, S3): sale SOLO de `realm_access.roles` de un token ya verificado.
// Se ignoran los roles que no son de la aplicación (offline_access, uma_authorization...). Si no queda
// ningún rol conocido, o queda más de uno, no hay rol (null) y la autorización deniega. Nunca se toma de los
// argumentos de una herramienta ni de la interfaz.
import { ROLES, type Role } from "../domain/authorization.ts";

const KNOWN_ROLES: ReadonlySet<string> = new Set(ROLES);

function realmRoles(payload: unknown): readonly unknown[] {
  if (typeof payload !== "object" || payload === null) return [];
  const realmAccess: unknown = Reflect.get(payload, "realm_access");
  if (typeof realmAccess !== "object" || realmAccess === null) return [];
  const roles: unknown = Reflect.get(realmAccess, "roles");
  return Array.isArray(roles) ? roles : [];
}

const isRole = (value: unknown): value is Role =>
  typeof value === "string" && KNOWN_ROLES.has(value);

export function roleFromClaims(payload: unknown): Role | null {
  const known = new Set(realmRoles(payload).filter(isRole));
  const [only, ...others] = known;
  return only !== undefined && others.length === 0 ? only : null;
}
