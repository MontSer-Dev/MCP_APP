// Comprobación de los límites de peticiones por minuto (Parte 9, A3; S2.5, S3.4). Solo en el ENTORNO DE
// PRUEBAS, con los límites de producción (sin deploy/pruebas/docker-compose.zap.yml) y con el contenedor
// app recién recreado, porque los contadores están en memoria: 120 por minuto en el servidor, 60 por
// persona y 20 escrituras por minuto por persona (el cupo diario, en limite-diario.js).
// Orden de los limitadores (index.ts): persona, servidor, cuerpo y escrituras. Las ventanas son fijas y
// empiezan con la primera petición de cada clave. Un solo VU, en secuencia, para que los recuentos sean
// exactos (unos 15 segundos):
//   1. pepe crea 25 tareas: 20 con 200 y 5 con 429 (escrituras_minuto). Llevan 25 de persona y servidor.
//   2. pepe lista hasta su cupo por persona (35 más, hasta 60) y otras 5 veces con 429 (persona); luis
//      lista después de cada intento de pepe y siempre recibe 200. El servidor llega a 25 + 35 + 40 = 100.
//   3. 21 peticiones sin token: 401, y no gastan el cupo común (comprobado en la primera ejecución, en la
//      que se esperaba lo contrario): luis sigue recibiendo 200 aunque el servidor pasaría de 120.
// Con solo dos usuarios ficticios, el límite del servidor no se alcanza: cada persona se queda en 60 y
// 60 + 60 = 120. Lo cubren las pruebas unitarias (test/http/rate-limit.test.ts).
// Las escrituras se dan por buenas si el limitador las deja pasar (200 con resultado JSON-RPC): pepe ya
// está en el máximo de 500 tareas, así que la herramienta responde «limite_alcanzado».
// Los 429 no dicen qué límite saltó (mensaje genérico): el límite se deduce del orden y de los recuentos.
import { check } from "k6";
import { llamarHerramienta, respuestaAtendida, resultadoCorrecto, tokenDe } from "./comun.js";

const ESPERADOS = [200, 401, 429];

export const options = {
  scenarios: {
    limites: {
      executor: "shared-iterations",
      vus: 1,
      iterations: 1,
      maxDuration: "2m",
    },
  },
  thresholds: { checks: ["rate==1"] },
  setupTimeout: "60s",
};

export function setup() {
  return { pepe: tokenDe("pepe"), luis: tokenDe("luis") };
}

function llamar(token, herramienta, argumentos, paso) {
  return llamarHerramienta(token, herramienta, argumentos, {
    etiquetas: { paso },
    esperados: ESPERADOS,
  });
}

const crear = (token, paso) =>
  llamar(token, "crear_tarea", { titulo: "Tarea de límites (k6)" }, paso);
const listar = (token, paso) => llamar(token, "listar_tareas", {}, paso);

function pasoEscriturasPorMinuto(tokens) {
  const respuestas = [];
  // El nombre del paso va en su propia constante: junto a «tokens», gitleaks lo tomaba por una clave.
  const paso = "1-escrituras-minuto";
  const credencialPepe = tokens.pepe;
  for (let i = 0; i < 25; i += 1) respuestas.push(crear(credencialPepe, paso));
  check(respuestas, {
    "1. pepe: las 20 primeras escrituras del minuto con 200": (rs) =>
      rs.slice(0, 20).every(respuestaAtendida),
    "1. pepe: de la 21.ª a la 25.ª, 429 con Retry-After": (rs) =>
      rs.slice(20).every((r) => r.status === 429 && Number(r.headers["Retry-After"]) > 0),
  });
}

function pasoPorPersona(tokens) {
  const dePepe = [];
  const deLuis = [];
  for (let i = 0; i < 40; i += 1) {
    dePepe.push(listar(tokens.pepe, "2-persona"));
    deLuis.push(listar(tokens.luis, "2-persona"));
  }
  check(dePepe, {
    "2. pepe: 35 lecturas más con 200 (60 peticiones en el minuto)": (rs) =>
      rs.slice(0, 35).every(resultadoCorrecto),
    "2. pepe: de la 61.ª petición en adelante, 429": (rs) =>
      rs.slice(35).every((r) => r.status === 429),
  });
  check(deLuis, {
    "2. luis: 200 en las 40 lecturas mientras pepe recibe 429": (rs) => rs.every(resultadoCorrecto),
  });
}

function pasoSinToken(tokens) {
  const anonimas = [];
  for (let i = 0; i < 21; i += 1) anonimas.push(listar(undefined, "3-sin-token"));
  const luis = listar(tokens.luis, "3-sin-token");
  check(anonimas, {
    "3. sin token: 401 en las 21 peticiones": (rs) => rs.every((r) => r.status === 401),
  });
  check(luis, {
    "3. luis: 200 después; las peticiones sin token no gastan el cupo común": resultadoCorrecto,
  });
}

export default function (tokens) {
  pasoEscriturasPorMinuto(tokens);
  pasoPorPersona(tokens);
  pasoSinToken(tokens);
}
