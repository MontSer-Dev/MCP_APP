// Comprobación manual de los roles con un token REAL del Keycloak de desarrollo (cierre de la Parte 12, punto 1).
//
// Qué hace: abre el mismo flujo que Claude Desktop (código de autorización con PKCE, cliente público) contra el
// realm `mcp-app-dev`. TÚ inicias sesión en el navegador, con tu propia contraseña, directamente en Keycloak: este
// script nunca la ve ni la pide. Con el token obtenido comprueba la firma (RS256, claves públicas del realm), el
// emisor, el destinatario y la caducidad, y muestra solo un RESUMEN seguro (src/auth/token-inspection.ts): roles,
// scopes, vida del token, si trae `sid` y el rol que la aplicación deduciría con su propio código.
//
// Qué NO hace: no imprime ni guarda el token, el código, el `sub`, el correo ni el nombre; no lee `.env.keycloak`
// ni ningún secreto; no cambia nada en Keycloak; no llama al servidor MCP.
//
// Uso (en Windows, con el Keycloak del entorno encendido y el puerto 3335 libre):
//   node scripts/dev/inspeccionar-token.ts --esperado administracion
//   $env:NODE_EXTRA_CA_CERTS="C:mcp-app-produccioncaddy-root.crt"; node scripts/dev/inspeccionar-token.ts --entorno produccion --esperado tecnico
// `--entorno` es desarrollo (por defecto) o produccion. `--esperado` es opcional: si el rol deducido no coincide,
// termina con código 1.
import { createHash, createPublicKey, randomBytes, verify } from "node:crypto";
import { createServer } from "node:http";
import { decodeJwt, summarizeAccessToken } from "../../src/auth/token-inspection.ts";

// Entornos que se pueden comprobar. La producción local usa HTTPS con la autoridad local de Caddy: hay que arrancar
// node con NODE_EXTRA_CA_CERTS apuntando a su certificado raíz (ver el uso más abajo); este script no desactiva la
// comprobación del certificado.
const ENTORNOS = {
  desarrollo: {
    issuer: "http://localhost:8180/realms/mcp-app-dev",
    clientId: "mcp-app-dev-cliente",
    resource: "http://localhost:3000/mcp",
  },
  produccion: {
    issuer: "https://localhost/auth/realms/mcp-app",
    clientId: "mcp-app-cliente",
    resource: "https://localhost/mcp",
  },
} as const;
const entornoElegido = argumento("--entorno") ?? "desarrollo";
if (entornoElegido !== "desarrollo" && entornoElegido !== "produccion") {
  fail("--entorno debe ser desarrollo o produccion.");
}
const { issuer: ISSUER, clientId: CLIENT_ID, resource: RESOURCE } = ENTORNOS[entornoElegido];
const REDIRECT_HOST = "127.0.0.1";
const REDIRECT_PORT = 3335;
const REDIRECT_URI = `http://${REDIRECT_HOST}:${String(REDIRECT_PORT)}/oauth/callback`;
const SCOPES = "openid tareas:leer tareas:escribir";
const WAIT_MS = 180_000;

function fail(message: string): never {
  console.error(`ERROR: ${message}`);
  process.exit(1);
}

function argumento(nombre: string): string | undefined {
  const index = process.argv.indexOf(nombre);
  if (index === -1) return undefined;
  const value = process.argv[index + 1];
  if (value === undefined) fail(`${nombre} necesita un valor.`);
  return value;
}

const expectedRole = (): string | undefined => argumento("--esperado");

async function getJson(url: string): Promise<Record<string, unknown>> {
  const response = await fetch(url);
  if (!response.ok) fail(`Keycloak respondió ${String(response.status)} en ${url}.`);
  return (await response.json()) as Record<string, unknown>;
}

const text = (value: unknown, name: string): string =>
  typeof value === "string" ? value : fail(`Falta ${name} en la configuración del realm.`);

// Espera la redirección de Keycloak al puerto local y devuelve el código de autorización (comprobando `state`).
// El servidor es HTTP a propósito (Snyk lo marca como CWE-319, hallazgo aceptado): es la redirección «loopback» de
// las aplicaciones nativas (RFC 8252, 7.3), escucha SOLO en 127.0.0.1, la dirección http exacta está registrada en
// el cliente del realm de desarrollo, y lo que recibe (código de un solo uso con PKCE y `state`) no sirve sin el
// verificador, que nunca sale de este proceso. Un HTTPS local exigiría un certificado y otra redirección registrada.
function waitForCode(state: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const server = createServer((request, response) => {
      const url = new URL(request.url ?? "/", REDIRECT_URI);
      if (url.pathname !== "/oauth/callback") {
        response.writeHead(404).end();
        return;
      }
      const code = url.searchParams.get("code");
      const same = url.searchParams.get("state") === state;
      response.writeHead(code !== null && same ? 200 : 400, {
        "content-type": "text/plain; charset=utf-8",
      });
      response.end(
        code !== null && same
          ? "Listo. Ya puedes cerrar esta pestaña y volver a la terminal."
          : "Respuesta no válida. Vuelve a lanzar el script.",
      );
      server.close();
      if (code !== null && same) resolve(code);
      else reject(new Error("La respuesta de Keycloak no es válida (código o state)."));
    });
    server.on("error", () => {
      reject(new Error(`No se puede usar el puerto ${String(REDIRECT_PORT)}: ¿está en uso?`));
    });
    server.listen(REDIRECT_PORT, REDIRECT_HOST);
    setTimeout(() => {
      server.close();
      reject(new Error("Se agotó el tiempo esperando el inicio de sesión."));
    }, WAIT_MS).unref();
  });
}

// Comprueba la firma RS256 con las claves públicas del realm y los datos básicos del token.
async function verifyToken(token: string, jwksUri: string): Promise<readonly [string, boolean][]> {
  const [encodedHeader, encodedPayload, encodedSignature] = token.split(".");
  if (
    encodedHeader === undefined ||
    encodedPayload === undefined ||
    encodedSignature === undefined
  ) {
    return [["El token tiene tres partes", false]];
  }
  const header = JSON.parse(Buffer.from(encodedHeader, "base64url").toString("utf8")) as {
    alg?: string;
    kid?: string;
  };
  const jwks = (await getJson(jwksUri)) as { keys?: (JsonWebKey & { kid?: string })[] };
  const jwk = jwks.keys?.find((key) => key.kid === header.kid);
  const checks: [string, boolean][] = [["Algoritmo RS256", header.alg === "RS256"]];
  checks.push(["Clave pública del realm encontrada (kid)", jwk !== undefined]);
  if (jwk !== undefined) {
    const signatureOk = verify(
      "RSA-SHA256",
      Buffer.from(`${encodedHeader}.${encodedPayload}`),
      createPublicKey({ key: jwk, format: "jwk" }),
      Buffer.from(encodedSignature, "base64url"),
    );
    checks.push(["Firma válida", signatureOk]);
  }
  const claims = decodeJwt(token);
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  checks.push(["Emisor correcto (iss)", claims.iss === ISSUER]);
  checks.push([`Destinatario incluye ${RESOURCE} (aud)`, audience.includes(RESOURCE)]);
  checks.push([
    "No ha caducado (exp)",
    typeof claims.exp === "number" && claims.exp * 1000 > Date.now(),
  ]);
  return checks;
}

const expected = expectedRole();
const configuration = await getJson(`${ISSUER}/.well-known/openid-configuration`);
if (configuration.issuer !== ISSUER) fail("El emisor del realm no es el esperado.");
const authorizationEndpoint = text(configuration.authorization_endpoint, "authorization_endpoint");
const tokenEndpoint = text(configuration.token_endpoint, "token_endpoint");
const jwksUri = text(configuration.jwks_uri, "jwks_uri");

const verifier = randomBytes(32).toString("base64url");
const challenge = createHash("sha256").update(verifier).digest("base64url");
const state = randomBytes(16).toString("base64url");

const authorizationUrl = new URL(authorizationEndpoint);
authorizationUrl.search = new URLSearchParams({
  response_type: "code",
  client_id: CLIENT_ID,
  redirect_uri: REDIRECT_URI,
  scope: SCOPES,
  state,
  code_challenge: challenge,
  code_challenge_method: "S256",
  resource: RESOURCE,
  // Obliga a Keycloak a pedir usuario y contraseña aunque el navegador tenga una sesión abierta: así cada
  // ejecución comprueba al usuario que se escribe ahora y no al de la sesión anterior.
  prompt: "login",
}).toString();

console.log(
  "Abre esta dirección en tu navegador e inicia sesión con el usuario que quieres comprobar:",
);
console.log(`\n${authorizationUrl.toString()}\n`);
console.log("Esperando el inicio de sesión (máximo 3 minutos)...");

const code = await waitForCode(state).catch((error: unknown) =>
  fail(error instanceof Error ? error.message : "No se completó el inicio de sesión."),
);

const tokenResponse = await fetch(tokenEndpoint, {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: REDIRECT_URI,
    client_id: CLIENT_ID,
    code_verifier: verifier,
  }),
});
const tokenBody = (await tokenResponse.json()) as Record<string, unknown>;
if (!tokenResponse.ok || typeof tokenBody.access_token !== "string") {
  fail(
    `Keycloak no entregó el token (${String(tokenResponse.status)}, ${typeof tokenBody.error === "string" ? tokenBody.error : "sin detalle"}).`,
  );
}
const accessToken = tokenBody.access_token;

console.log("\n== Comprobaciones del token ==");
let allOk = true;
for (const [name, ok] of await verifyToken(accessToken, jwksUri)) {
  console.log(`${ok ? "OK " : "FALLA"}  ${name}`);
  allOk &&= ok;
}

const summary = summarizeAccessToken(decodeJwt(accessToken));
console.log("\n== Resumen (sin sub, correo ni nombre) ==");
console.log(`Emisor:               ${summary.issuer ?? "(falta)"}`);
console.log(`Destinatario (aud):   ${summary.audience.join(", ") || "(falta)"}`);
console.log(`Cliente (azp):        ${summary.authorizedParty ?? "(falta)"}`);
console.log(
  `Vida del token:       ${summary.lifespanSeconds === null ? "(desconocida)" : `${String(summary.lifespanSeconds)} s`}`,
);
console.log(`Scopes:               ${summary.scopes.join(" ") || "(ninguno)"}`);
console.log(`Roles del realm:      ${summary.realmRoles.join(", ") || "(ninguno)"}`);
console.log(`Roles de la app:      ${summary.appRoles.join(", ") || "(ninguno)"}`);
console.log(`Trae sid:             ${summary.hasSessionId ? "sí" : "no"}`);
console.log(`Claves del token:     ${summary.claimNames.join(", ")}`);
console.log(
  `\nROL QUE DEDUCE LA APLICACIÓN: ${summary.interpretedRole ?? "NINGUNO (se denegaría todo)"}`,
);

if (expected !== undefined && summary.interpretedRole !== expected) {
  console.error(`\nFALLA: se esperaba «${expected}».`);
  process.exit(1);
}
if (!allOk) process.exit(1);
console.log(expected === undefined ? "\nListo." : `\nCORRECTO: el rol es «${expected}».`);
