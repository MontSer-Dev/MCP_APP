// Comprobación del cupo diario de escrituras por persona (Parte 9, A3; S2.5, S3.4). Solo en el ENTORNO DE
// PRUEBAS, con los límites de producción (sin deploy/pruebas/docker-compose.zap.yml) y con el contenedor
// app recién recreado, porque los contadores están en memoria: 20 escrituras por minuto y 200 al día.
// Un solo VU, en secuencia (unos 11 minutos, casi todos de espera): en 10 ventanas de un minuto, pepe crea
// 20 tareas en cada una (200 en el día); en la undécima ventana, su siguiente escritura recibe 429
// (escrituras_dia) aunque el cupo por minuto esté libre.
// Las escrituras se dan por buenas si el limitador las deja pasar (200 con resultado JSON-RPC): pepe ya
// está en el máximo de 500 tareas, así que la herramienta responde «limite_alcanzado».
import { check, sleep } from "k6";
import { llamarHerramienta, respuestaAtendida, tokenDe } from "./comun.js";

const VENTANA_S = 61;

export const options = {
  scenarios: {
    limite_diario: {
      executor: "shared-iterations",
      vus: 1,
      iterations: 1,
      maxDuration: "15m",
    },
  },
  thresholds: { checks: ["rate==1"] },
  setupTimeout: "60s",
};

export function setup() {
  return { pepe: tokenDe("pepe") };
}

const crear = (token) =>
  llamarHerramienta(
    token,
    "crear_tarea",
    { titulo: "Tarea de límites (k6)" },
    { etiquetas: { paso: "escrituras-dia" }, esperados: [200, 429] },
  );

export default function (tokens) {
  let atendidas = 0;
  for (let ventana = 0; ventana < 10; ventana += 1) {
    if (ventana > 0) sleep(VENTANA_S);
    for (let i = 0; i < 20; i += 1) {
      if (respuestaAtendida(crear(tokens.pepe))) atendidas += 1;
    }
  }
  sleep(VENTANA_S);
  const ultima = crear(tokens.pepe);
  check(atendidas, { "pepe: 200 escrituras con 200 en el día": (n) => n === 200 });
  check(ultima, {
    "pepe: la 201.ª escritura del día, 429 con el minuto libre": (r) => r.status === 429,
  });
}
