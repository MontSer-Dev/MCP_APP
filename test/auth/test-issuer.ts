// Emisor de tokens solo para las pruebas (Parte 7, S3.3: «Genera claves de prueba solo para los tests»).
// Crea sus claves al arrancar, publica las públicas en un servidor JWKS del loopback y firma tokens con
// datos sintéticos. Nunca toca Keycloak ni claves reales. Mismo patrón que la prueba H3 de la Parte 1.
import { createHmac, generateKeyPairSync, type KeyObject, sign } from "node:crypto";
import { createServer, type Server } from "node:http";

export const RECURSO = "http://localhost:3000/mcp";
export const METADATOS = "http://localhost:3000/.well-known/oauth-protected-resource/mcp";

const base64url = (value: unknown): string =>
  Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

export type Firma = "valida" | "otra-clave" | "none" | "hs256-con-clave-publica" | "es256";

export interface EmisorDePrueba {
  readonly issuer: string;
  readonly jwksUrl: URL;
  /** Datos de un token válido para RECURSO, con sub y scopes sintéticos, que caduca en 5 minutos. */
  datos(extra?: Record<string, unknown>): Record<string, unknown>;
  firmar(datos: Record<string, unknown>, firma?: Firma): string;
  cerrar(): Promise<void>;
}

// `unref`: el servidor JWKS no mantiene vivo el proceso de pruebas (para emisores compartidos que nadie cierra).
export async function arrancarEmisor(
  options: { readonly unref?: boolean } = {},
): Promise<EmisorDePrueba> {
  const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const extraña = generateKeyPairSync("rsa", { modulusLength: 2048 });
  // Clave EC publicada en el mismo JWKS: un token ES256 firmado con ella es auténtico, pero el servidor
  // solo admite RS256 (D-1). Sirve para probar que el algoritmo está fijado.
  const ec = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const keys = [
    { ...rsa.publicKey.export({ format: "jwk" }), kid: "rsa-1", alg: "RS256", use: "sig" },
    { ...ec.publicKey.export({ format: "jwk" }), kid: "ec-1", alg: "ES256", use: "sig" },
  ];
  const server: Server = createServer((_request, response) => {
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ keys }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  if (options.unref === true) server.unref();
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  const issuer = `http://localhost:${String(port)}/realms/prueba`;

  const firmarCon = (header: Record<string, unknown>, datos: Record<string, unknown>) => {
    const contenido = `${base64url(header)}.${base64url(datos)}`;
    return { contenido, bytes: Buffer.from(contenido) };
  };
  const rs256 = (key: KeyObject, datos: Record<string, unknown>) => {
    const { contenido, bytes } = firmarCon({ alg: "RS256", typ: "JWT", kid: "rsa-1" }, datos);
    return `${contenido}.${sign("sha256", bytes, key).toString("base64url")}`;
  };

  return {
    issuer,
    jwksUrl: new URL(`http://127.0.0.1:${String(port)}/certs`),
    datos(extra = {}) {
      const ahora = Math.floor(Date.now() / 1000);
      return {
        iss: issuer,
        sub: "sintetico-1",
        aud: RECURSO,
        azp: "cliente-sintetico",
        iat: ahora,
        exp: ahora + 300,
        scope: "tareas:leer tareas:escribir",
        ...extra,
      };
    },
    firmar(datos, firma = "valida") {
      switch (firma) {
        case "valida":
          return rs256(rsa.privateKey, datos);
        case "otra-clave":
          return rs256(extraña.privateKey, datos);
        case "none":
          return `${firmarCon({ alg: "none", typ: "JWT" }, datos).contenido}.`;
        case "hs256-con-clave-publica": {
          const secreto = Buffer.from(rsa.publicKey.export({ format: "pem", type: "spki" }));
          const { contenido } = firmarCon({ alg: "HS256", typ: "JWT", kid: "rsa-1" }, datos);
          return `${contenido}.${createHmac("sha256", secreto).update(contenido).digest("base64url")}`;
        }
        case "es256": {
          const { contenido, bytes } = firmarCon({ alg: "ES256", typ: "JWT", kid: "ec-1" }, datos);
          const firmaEc = sign("sha256", bytes, { key: ec.privateKey, dsaEncoding: "ieee-p1363" });
          return `${contenido}.${firmaEc.toString("base64url")}`;
        }
      }
    },
    cerrar: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
      }),
  };
}
