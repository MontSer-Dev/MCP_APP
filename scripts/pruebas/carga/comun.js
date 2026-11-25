// Piezas comunes de la prueba de carga (Parte 9, A3). Se ejecuta dentro del contenedor de k6, en la red
// del Caddy de pruebas: para k6, https://localhost es ese Caddy.
// - TLS se verifica contra la raíz pública del Caddy de pruebas (SSL_CERT_FILE, que pone carga.sh).
// - Las contraseñas de los usuarios ficticios llegan por variables de entorno; los tokens viven solo en
//   memoria y nunca se escriben en la salida. Los errores nombran el usuario o el estado, nunca el secreto.
// - k6 publica __ENV como global; se lee por globalThis para que ESLint no lo tome por indefinido.
import http from "k6/http";

export const BASE = "https://localhost";
const TOKEN_URL = `${BASE}/auth/realms/mcp-app/protocol/openid-connect/token`;
const ENV = globalThis.__ENV;

function contrasenaDe(usuario) {
  const valores = { pepe: ENV.PEPE_PASSWORD, luis: ENV.LUIS_PASSWORD };
  const valor = valores[usuario];
  if (!valor) throw new Error(`Falta la contraseña de ${usuario} en el entorno.`);
  return valor;
}

/** Token de acceso de un usuario ficticio con el cliente zap-pruebas (flujo de contraseña, 1 h). */
export function tokenDe(usuario) {
  const respuesta = http.post(
    TOKEN_URL,
    {
      grant_type: "password",
      client_id: "zap-pruebas",
      username: usuario,
      password: contrasenaDe(usuario),
    },
    { tags: { name: "token" } },
  );
  if (respuesta.status !== 200) {
    throw new Error(
      `Keycloak rechazó el token de ${usuario} (${respuesta.status}). ¿Existe el cliente zap-pruebas?`,
    );
  }
  return respuesta.json("access_token");
}

let siguienteId = 1;

function llamada(herramienta, argumentos) {
  siguienteId += 1;
  return JSON.stringify({
    jsonrpc: "2.0",
    id: siguienteId,
    method: "tools/call",
    params: { name: herramienta, arguments: argumentos },
  });
}

/**
 * POST /mcp con una llamada a herramienta; token undefined envía la petición sin autenticar.
 * `esperados`: estados que no cuentan como fallo en http_req_failed (por defecto, solo 200).
 */
export function llamarHerramienta(token, herramienta, argumentos, opciones = {}) {
  const { etiquetas = {}, esperados = [200] } = opciones;
  const cabeceras = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  };
  if (token !== undefined) cabeceras.Authorization = `Bearer ${token}`;
  return http.post(`${BASE}/mcp`, llamada(herramienta, argumentos), {
    headers: cabeceras,
    tags: { name: herramienta, ...etiquetas },
    responseCallback: http.expectedStatuses(...esperados),
  });
}

/** Mensaje JSON-RPC de una respuesta SSE con 200, o undefined. */
function mensajeJsonRpc(respuesta) {
  if (respuesta.status !== 200 || typeof respuesta.body !== "string") return undefined;
  const linea = respuesta.body.split("\n").find((l) => l.startsWith("data: "));
  if (linea === undefined) return undefined;
  try {
    return JSON.parse(linea.slice(6));
  } catch {
    return undefined;
  }
}

/**
 * true si el servidor atendió la llamada: 200 con resultado JSON-RPC, aunque la herramienta devuelva un
 * error de negocio. pepe ya tiene cientos de tareas del análisis de ZAP y llega pronto al máximo de 500
 * por propietario: sus altas siguen pasando por el limitador, la transacción y el recuento, pero terminan
 * en «limite_alcanzado».
 */
export function respuestaAtendida(respuesta) {
  const mensaje = mensajeJsonRpc(respuesta);
  return mensaje !== undefined && mensaje.result !== undefined;
}

/** true si la respuesta trae un resultado JSON-RPC sin error de herramienta. */
export function resultadoCorrecto(respuesta) {
  const mensaje = mensajeJsonRpc(respuesta);
  return mensaje !== undefined && mensaje.result !== undefined && mensaje.result.isError !== true;
}
