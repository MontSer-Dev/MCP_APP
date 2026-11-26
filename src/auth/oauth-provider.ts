// El servidor MCP como recurso protegido OAuth 2.1 (Parte 7, C1–C3; S4, S6; decisión D-1). Keycloak emite
// los tokens; aquí solo se verifican. Se usa el proveedor genérico de mcp-use porque el de Keycloak no deja
// fijar los algoritmos (auditoría H3). El verificador comprueba la firma con las claves públicas del
// emisor, `iss`, `exp`, `nbf`, que existan `exp` y `sub`, y que el token sea para este recurso (`aud`).
import { createJwtVerifier, oauthCustomProvider } from "mcp-use/oauth";
import type { AuthConfig } from "../config/auth-config.ts";
import { writeInternalLog } from "../observability/internal-log.ts";
import { SCOPE_READ, SCOPE_WRITE } from "../mcp/tool-scopes.ts";
import { toCallerIdentity } from "./caller-identity.ts";
import { roleFromClaims } from "./caller-role.ts";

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

// Parte 8, A5 (CLAUDE.md: «Errores hacia fuera: mensajes genéricos»; aviso 2 del verificador de la PR B).
// mcp-use copia el mensaje del error del verificador en el cuerpo del 401 y en WWW-Authenticate. Se cambia
// por uno fijo, igual para todos los motivos; el código OAuth (invalid_token) se mantiene, porque es lo que
// usa el cliente para renovar el token. Texto en ASCII: mcp-use sustituye en la cabecera lo que no lo es.
export const GENERIC_TOKEN_ERROR = "Invalid access token";
// El motivo concreto va al registro interno solo si es texto corto y simple (los de jose y mcp-use lo son);
// nunca contiene el token.
const SAFE_REASON = /^[\w "'.,:()-]{1,200}$/;

function withGenericMessage(error: unknown): unknown {
  if (!(error instanceof Error)) return error;
  const { code } = error as Error & { code?: unknown };
  if (typeof code !== "string") return error;
  // mcp-use envuelve los fallos de jose en «JWT verification failed» y deja el motivo real en `cause`.
  const { cause } = error as Error & { cause?: unknown };
  const reason = cause instanceof Error ? cause.message : error.message;
  writeInternalLog({
    evento: "token_rechazado",
    codigo: code,
    motivo: SAFE_REASON.test(reason) ? reason : undefined,
  });
  // Mismo objeto (y misma clase de error de mcp-use), solo con el mensaje genérico.
  error.message = GENERIC_TOKEN_ERROR;
  return error;
}

export function createAccessTokenVerifier(config: AuthConfig): AccessTokenVerifier {
  const verifier = createJwtVerifier({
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
  const verify = verifier.verifyAccessToken.bind(verifier);
  verifier.verifyAccessToken = async (token) => {
    try {
      return await verify(token);
    } catch (error) {
      throw withGenericMessage(error);
    }
  };
  return verifier;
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
    // Solo pasa a las herramientas la identidad validada (emisor y sub) y el rol de realm (Parte 10, S8.1;
    // único sitio donde se lee, con `roleFromClaims`). El resto de datos del token no se copia, y los
    // permisos nunca salen del token: los decide la función de autorización.
    mapAuthInfo: (authInfo) => ({
      user: {
        ...toCallerIdentity(authInfo.extra?.payload),
        role: roleFromClaims(authInfo.extra?.payload),
      },
      payload: {},
      permissions: [],
    }),
  });
}
