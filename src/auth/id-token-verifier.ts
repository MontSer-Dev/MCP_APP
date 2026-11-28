// Verificación del id_token del inicio de sesión en el navegador para la descarga del informe (cierre de la Parte 13).
// Dice QUIÉN es la persona que abre el enlace de descarga. Reutiliza el verificador JWT de mcp-use (el mismo del
// servidor): comprueba la firma con las claves del emisor (solo RS256, el algoritmo del realm), `iss`, `exp` y que
// el token sea para el cliente de descargas (`aud`), no para el recurso MCP. Después exige `sub` y que el `nonce` sea
// el de ESTE inicio de sesión (impide reutilizar un id_token de otro). Devuelve emisor y subject, nada más. Todo
// fallo lanza un error genérico: ni el token ni el motivo salen de aquí.
import { createJwtVerifier } from "mcp-use/oauth";

export interface IdTokenVerifierConfig {
  readonly issuer: string;
  readonly jwksUrl: URL;
  // Cliente de Keycloak del flujo de descargas: el `aud` del id_token.
  readonly clientId: string;
}

export interface VerifiedIdentity {
  readonly issuer: string;
  readonly subject: string;
}

export type IdTokenVerifier = (
  idToken: string,
  expected: { readonly nonce: string; readonly clientId: string },
) => Promise<VerifiedIdentity>;

const invalid = (): Error => new Error("id_token no válido");

export function createIdTokenVerifier(config: IdTokenVerifierConfig): IdTokenVerifier {
  const verifier = createJwtVerifier({
    issuer: config.issuer,
    jwksUrl: config.jwksUrl,
    // `resource` es obligatorio en mcp-use y aquí no tiene sentido (no es un token de acceso al recurso): se fija
    // una dirección local cualquiera y la comprobación real es `audience`, que es el cliente de descargas.
    resource: new URL("http://localhost/descargas"),
    audience: config.clientId,
    algorithms: ["RS256"],
  });
  return async (idToken, expected) => {
    if (expected.clientId !== config.clientId || expected.nonce === "") throw invalid();
    try {
      const info = await verifier.verifyAccessToken(idToken);
      // mcp-use deja las reclamaciones verificadas en `extra.payload`.
      const payload = ((info.extra as { payload?: unknown } | undefined)?.payload ?? {}) as Record<
        string,
        unknown
      >;
      const subject = payload["sub"];
      if (payload["nonce"] !== expected.nonce) throw invalid();
      if (typeof subject !== "string" || subject === "") throw invalid();
      return { issuer: config.issuer, subject };
    } catch {
      throw invalid();
    }
  };
}
