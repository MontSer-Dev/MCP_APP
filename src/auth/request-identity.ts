// Identidad de una petición HTTP (Parte 7, C5): para los middlewares, que no reciben `ctx.auth`. Verifica
// el token Bearer con el mismo verificador que mcp-use (firma, emisor, caducidad, destinatario y RS256) y
// devuelve la tupla (emisor, sub). Sin token válido no hay identidad: nunca se lee nada sin verificar.
import type { AccessTokenVerifier } from "./oauth-provider.ts";
import { type CallerIdentity, toCallerIdentity } from "./caller-identity.ts";

export function identityFromRequest(verifier: AccessTokenVerifier) {
  return async (request: Request): Promise<CallerIdentity | undefined> => {
    const [esquema, token, ...resto] = (request.headers.get("authorization") ?? "").split(" ");
    if (esquema?.toLowerCase() !== "bearer" || !token || resto.length > 0) return undefined;
    try {
      const authInfo = await verifier.verifyAccessToken(token);
      return toCallerIdentity(authInfo.extra?.payload);
    } catch {
      return undefined;
    }
  };
}
