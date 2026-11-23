// Configuración de la autenticación (Parte 7, C1; S1, S6): el emisor de los tokens, la URL de sus claves
// públicas y la URL de este servidor como recurso protegido. Se valida con Zod al arrancar y no tiene
// valores por defecto: un servidor que no sabe a quién creer no arranca. El error nombra la variable y
// nunca repite el valor recibido.
import { z } from "zod";

export interface AuthConfig {
  readonly issuer: string;
  readonly jwksUrl: URL;
  readonly resource: string;
}

// URL absoluta http o https, sin credenciales, consulta ni fragmento. El emisor y el recurso se comparan
// literalmente con los datos del token, así que tampoco admiten barra final.
const httpUrl = (options: { readonly trailingSlash: boolean }) =>
  z.string().refine((valor) => {
    if (!URL.canParse(valor)) return false;
    const url = new URL(valor);
    const esHttp = url.protocol === "http:" || url.protocol === "https:";
    const limpia = !url.username && !url.password && !url.search && !url.hash;
    return esHttp && limpia && (options.trailingSlash || !valor.endsWith("/"));
  });

const schema = z.object({
  OAUTH_ISSUER: httpUrl({ trailingSlash: false }),
  OAUTH_JWKS_URL: httpUrl({ trailingSlash: true }),
  MCP_RESOURCE_URL: httpUrl({ trailingSlash: false }),
});

type Variable = keyof z.input<typeof schema>;

export function loadAuthConfig(env: Readonly<Record<string, string | undefined>>): AuthConfig {
  const resultado = schema.safeParse({
    OAUTH_ISSUER: env.OAUTH_ISSUER,
    OAUTH_JWKS_URL: env.OAUTH_JWKS_URL,
    MCP_RESOURCE_URL: env.MCP_RESOURCE_URL,
  });
  if (!resultado.success) {
    const variable = resultado.error.issues[0]?.path[0] as Variable;
    throw new Error(`El servidor no está configurado: ${variable}.`);
  }
  return {
    issuer: resultado.data.OAUTH_ISSUER,
    jwksUrl: new URL(resultado.data.OAUTH_JWKS_URL),
    resource: resultado.data.MCP_RESOURCE_URL,
  };
}
