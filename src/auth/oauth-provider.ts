// El servidor MCP como recurso protegido OAuth 2.1 (Parte 7, C1–C3; S4, S6; decisión D-1). Keycloak emite
// los tokens; aquí solo se verifican. Se usa el proveedor genérico de mcp-use porque el de Keycloak no deja
// fijar los algoritmos (auditoría H3). El verificador comprueba la firma con las claves públicas del
// emisor, `iss`, `exp`, `nbf`, que existan `exp` y `sub`, y que el token sea para este recurso (`aud`).
import { createJwtVerifier, oauthCustomProvider } from "mcp-use/oauth";
import type { AuthConfig } from "../config/auth-config.ts";
import { SCOPE_READ, SCOPE_WRITE } from "../mcp/tool-scopes.ts";
import { toCallerIdentity } from "./caller-identity.ts";

// Scopes de mínimo privilegio (D-3): leer tareas y escribirlas. Cada herramienta declara el suyo.
const TASK_SCOPES = [SCOPE_READ, SCOPE_WRITE];

// Keycloak publica sus extremos OIDC bajo la URL del realm, que es el emisor.
function keycloakMetadata(issuer: string) {
  return {
    issuer,
    authorization_endpoint: `${issuer}/protocol/openid-connect/auth`,
    token_endpoint: `${issuer}/protocol/openid-connect/token`,
    response_types_supported: ["code"],
    code_challenge_methods_supported: ["S256"],
  };
}

export type AccessTokenVerifier = ReturnType<typeof createJwtVerifier>;

export function createAccessTokenVerifier(config: AuthConfig): AccessTokenVerifier {
  return createJwtVerifier({
    issuer: config.issuer,
    jwksUrl: config.jwksUrl,
    resource: new URL(config.resource),
    // `aud` debe incluir este recurso siempre. Sin esta opción, mcp-use acepta en su lugar un dato `resource`
    // que coincida, aunque `aud` sea de otro servicio (aviso 1 del verificador de la PR B).
    audience: config.resource,
    // Solo RS256, el algoritmo del realm: un token firmado con otro algoritmo no se acepta aunque su clave
    // esté publicada (confusión de algoritmos).
    algorithms: ["RS256"],
  });
}

// El verificador se puede compartir (C5): el límite de escrituras por persona usa el mismo, con la misma
// caché de claves públicas.
export function createOAuthProvider(
  config: AuthConfig,
  verifier: AccessTokenVerifier = createAccessTokenVerifier(config),
) {
  return oauthCustomProvider({
    resource: config.resource,
    scopesSupported: TASK_SCOPES,
    createTokenVerifier: () => verifier,
    oauthMetadata: keycloakMetadata(config.issuer),
    // Solo pasa a las herramientas la identidad validada (emisor y sub). El resto de datos del token no
    // se copia, y los permisos nunca salen del token: los decide la función de autorización.
    mapAuthInfo: (authInfo) => ({
      user: toCallerIdentity(authInfo.extra?.payload),
      payload: {},
      permissions: [],
    }),
  });
}
