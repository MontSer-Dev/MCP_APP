// Prueba de capacidad (Parte 9, A3; S2.5, S3.4). Solo en el ENTORNO DE PRUEBAS y con los límites de
// peticiones subidos (deploy/pruebas/docker-compose.zap.yml): mide el servidor, no el limitador.
// - Escalones de llegada constante: 10, 25, 50, 100, 150, 200, 300, 350 y 400 peticiones por segundo, 40 s
//   cada uno (6 min como máximo).
// - Mezcla: 90 % lecturas (listar_tareas; 70 % de pepe, que tiene cientos de tareas, y 30 % de luis) y
//   10 % escrituras (crear_tarea de pepe).
// - Se detiene en cuanto un escalón supera el 5 % de errores o 2 s de p95: el portátil del responsable no
//   se lleva más allá del punto de degradación.
import { check } from "k6";
import { llamarHerramienta, respuestaAtendida, resultadoCorrecto, tokenDe } from "./comun.js";

const DURACION_S = 40;
const ESCALONES = [10, 25, 50, 100, 150, 200, 300, 350, 400];

const nombre = (tasa) => `e${String(tasa).padStart(3, "0")}`;

const scenarios = {};
const thresholds = {};
ESCALONES.forEach((tasa, i) => {
  scenarios[nombre(tasa)] = {
    executor: "constant-arrival-rate",
    rate: tasa,
    timeUnit: "1s",
    duration: `${String(DURACION_S)}s`,
    startTime: `${String(i * DURACION_S)}s`,
    preAllocatedVUs: Math.ceil(tasa / 5) + 5,
    maxVUs: tasa * 2 + 10,
    gracefulStop: "5s",
  };
  const etiqueta = `{scenario:${nombre(tasa)}}`;
  thresholds[`http_req_failed${etiqueta}`] = [
    { threshold: "rate<0.05", abortOnFail: true, delayAbortEval: "10s" },
  ];
  thresholds[`http_req_duration${etiqueta}`] = [
    { threshold: "p(95)<2000", abortOnFail: true, delayAbortEval: "10s" },
  ];
  thresholds[`checks${etiqueta}`] = ["rate>0.95"];
  thresholds[`dropped_iterations${etiqueta}`] = ["count<1000000"];
});

export const options = { scenarios, thresholds, setupTimeout: "60s" };

export function setup() {
  return { pepe: tokenDe("pepe"), luis: tokenDe("luis") };
}

export default function (tokens) {
  const azar = Math.random();
  if (azar < 0.1) {
    const alta = llamarHerramienta(tokens.pepe, "crear_tarea", { titulo: "Tarea de carga (k6)" });
    check(alta, { "escritura atendida (200 con resultado JSON-RPC)": respuestaAtendida });
    return;
  }
  const lectura = llamarHerramienta(tokens[azar < 0.73 ? "pepe" : "luis"], "listar_tareas", {});
  check(lectura, { "lectura correcta (200 con tareas)": resultadoCorrecto });
}
