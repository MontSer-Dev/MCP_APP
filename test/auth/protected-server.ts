// Servidor protegido para las pruebas de herramientas (Parte 7, C4): las herramientas declaran scopes, y
// mcp-use solo lo admite en un servidor con OAuth. Un emisor de prueba compartido por cada fichero de
// pruebas firma los tokens; sus claves se crean al cargar este módulo y nunca salen de la prueba.
import { MCPServer } from "mcp-use";
import { vi } from "vitest";
import { createOAuthProvider } from "../../src/auth/oauth-provider.ts";
import { SERVER_INFO } from "../characterization/mcp-use/harness.ts";
import { arrancarEmisor, RECURSO } from "./test-issuer.ts";

export const emisor = await arrancarEmisor({ unref: true });

export const LEER_Y_ESCRIBIR = "tareas:leer tareas:escribir";

export function servidorProtegido() {
  return new MCPServer({
    ...SERVER_INFO,
    oauth: createOAuthProvider({
      issuer: emisor.issuer,
      jwksUrl: emisor.jwksUrl,
      resource: RECURSO,
    }),
  });
}

/**
 * Cabecera Authorization con un token válido para el subject y los scopes indicados. Por defecto lleva el
 * rol de realm `tecnico` (Parte 10): sin rol, la función de autorización lo deniega todo.
 */
export function conToken(
  scope: string = LEER_Y_ESCRIBIR,
  sub = "sintetico-1",
  roles: readonly string[] = ["tecnico"],
): { authorization: string } {
  const datos = emisor.datos({ scope, sub, realm_access: { roles } });
  return { authorization: `Bearer ${emisor.firmar(datos)}` };
}

/**
 * Variables OAuth de index.ts apuntando al emisor de prueba; llamar antes de importar index.ts. También
 * elige la persistencia en memoria (Parte 8, L3: PERSISTENCE es obligatoria); una prueba puede cambiarla.
 */
export function entornoOAuthDePrueba(): void {
  vi.stubEnv("PERSISTENCE", "memory");
  vi.stubEnv("OAUTH_ISSUER", emisor.issuer);
  vi.stubEnv("OAUTH_JWKS_URL", emisor.jwksUrl.href);
  vi.stubEnv("MCP_RESOURCE_URL", RECURSO);
}
