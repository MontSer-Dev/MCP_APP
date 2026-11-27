// Inspección de un token de acceso para comprobar a mano qué lleva de verdad (herramienta de desarrollo: la usa
// `scripts/dev/inspeccionar-token.ts`). Solo devuelve un RESUMEN seguro: el emisor, el destinatario, la vida del
// token, los scopes, los roles, si trae `sid` y el rol que la aplicación deduciría (`roleFromClaims`, el mismo
// código del servidor). Nunca el `sub`, el correo, el nombre ni el token; de las demás claves solo sus NOMBRES,
// para ver si el token arrastra datos personales sin mostrarlos (D5, PRIV).
import type { Role } from "../domain/authorization.ts";
import { ROLES } from "../domain/authorization.ts";
import { roleFromClaims } from "./caller-role.ts";

export interface TokenSummary {
  readonly issuer: string | null;
  readonly audience: readonly string[];
  readonly authorizedParty: string | null;
  // `exp - iat` en segundos; null si falta alguno de los dos.
  readonly lifespanSeconds: number | null;
  readonly scopes: readonly string[];
  // Todos los roles de realm del token y, de ellos, los que son de la aplicación.
  readonly realmRoles: readonly string[];
  readonly appRoles: readonly string[];
  // Lo que `authorize` recibiría: un único rol de la aplicación, o null (y entonces se deniega todo).
  readonly interpretedRole: Role | null;
  readonly hasSessionId: boolean;
  // Nombres (no valores) de todas las claves del token, ordenados.
  readonly claimNames: readonly string[];
}

const KNOWN: ReadonlySet<string> = new Set(ROLES);

const asString = (value: unknown): string | null => (typeof value === "string" ? value : null);

function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function realmRolesOf(payload: Record<string, unknown>): string[] {
  const access = payload.realm_access;
  if (typeof access !== "object" || access === null) return [];
  return strings((access as Record<string, unknown>).roles);
}

export function summarizeAccessToken(payload: Record<string, unknown>): TokenSummary {
  const realmRoles = realmRolesOf(payload);
  const iat = payload.iat;
  const exp = payload.exp;
  return {
    issuer: asString(payload.iss),
    audience: strings(payload.aud),
    authorizedParty: asString(payload.azp),
    lifespanSeconds: typeof iat === "number" && typeof exp === "number" ? exp - iat : null,
    scopes: (asString(payload.scope) ?? "").split(" ").filter((scope) => scope !== ""),
    realmRoles,
    appRoles: realmRoles.filter((role) => KNOWN.has(role)),
    interpretedRole: roleFromClaims(payload),
    hasSessionId: typeof payload.sid === "string" && payload.sid !== "",
    claimNames: Object.keys(payload).sort(),
  };
}

// Decodifica las partes de un JWT SIN verificar la firma (quien lo use debe verificarla aparte). Ante cualquier
// texto que no sea un token, un error fijo que no repite lo recibido.
export function decodeJwt(token: string): Record<string, unknown> {
  const invalid = (): Error => new Error("El texto no es un token válido.");
  const parts = token.split(".");
  if (parts.length !== 3 || parts[1] === undefined || parts[1] === "") throw invalid();
  try {
    const value: unknown = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (typeof value !== "object" || value === null || Array.isArray(value)) throw invalid();
    return value as Record<string, unknown>;
  } catch {
    throw invalid();
  }
}
