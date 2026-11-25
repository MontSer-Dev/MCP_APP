// Vigilante de monitorización (Parte 9, B1; docs/monitorizacion.md). Una evaluación por ejecución; la
// tarea programada de Windows lo lanza cada 5 minutos. Se ejecuta con el Node de Windows (22.18 o posterior
// ejecuta TypeScript directamente), sin dependencias:
//   node scripts/monitorizacion/vigilar.ts --proyecto mcp-app-produccion|mcp-app-pruebas
//     [--ventana 5m] [--dir C:/mcp-app-monitorizacion] [--umbrales <fichero.json>] [--simulacro]
// Esta parte solo hace E/S: lee `docker logs` y `docker inspect` por nombre de contenedor (nunca el fichero
// con las contraseñas del despliegue), hace la sonda HTTPS, añade una fila de recuentos al CSV y avisa. La
// lógica está en senales.ts. Nunca guarda ni muestra una línea de registro: solo números (sección 2.3).
import { execFile } from "node:child_process";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { request } from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  CABECERA_CSV,
  caidosDeUltimaFila,
  contarSenales,
  estadoContenedor,
  evaluar,
  filaCsv,
  leerOpciones,
  leerUmbrales,
  mensajeAviso,
  type Opciones,
  SERVICIOS,
  UMBRALES_INICIALES,
} from "./senales.ts";

const ejecutar = promisify(execFile);
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_REPOSITORIO = path.resolve(AQUI, "..", "..");
// Raíz pública (no secreta) de la autoridad local de Caddy, como en scripts/pruebas/zap-api.sh.
const RAIZ_CA_EN_CADDY = "/data/caddy/pki/authorities/local/root.crt";
const ESTADO_Y_SALUD =
  "{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}";
const ESPERA_SONDA_MS = 10_000;

async function docker(args: readonly string[]): Promise<string | undefined> {
  try {
    const { stdout, stderr } = await ejecutar("docker", args, {
      maxBuffer: 64 * 1024 * 1024,
      windowsHide: true,
    });
    return `${stdout}\n${stderr}`;
  } catch {
    return undefined;
  }
}

const lineas = (texto: string | undefined): string[] => (texto ?? "").split(/\r?\n/);

// Copia la raíz de la autoridad local de Caddy del proyecto elegido y la lee. Sin ella no hay sonda: nunca
// se desactiva la verificación TLS.
async function raizCaddy(o: Opciones): Promise<string | undefined> {
  const destino = path.join(o.dir, `caddy-raiz-${o.proyecto}.crt`);
  const copiada = await docker(["cp", "-q", `${o.proyecto}-caddy-1:${RAIZ_CA_EN_CADDY}`, destino]);
  if (copiada === undefined) return undefined;
  return readFile(destino, "utf8").catch(() => undefined);
}

/** Estado HTTP de GET https://localhost/mcp (se espera 401); 0 si no responde o falla TLS. */
function sonda(ca: string | undefined): Promise<number> {
  if (ca === undefined) return Promise.resolve(0);
  return new Promise((resolver) => {
    const peticion = request(
      {
        hostname: "localhost",
        port: 443,
        path: "/mcp",
        method: "GET",
        servername: "localhost",
        ca,
        rejectUnauthorized: true,
        timeout: ESPERA_SONDA_MS,
      },
      (respuesta) => {
        respuesta.resume();
        resolver(respuesta.statusCode ?? 0);
      },
    );
    peticion.on("timeout", () => peticion.destroy());
    peticion.on("error", () => {
      resolver(0);
    });
    peticion.end();
  });
}

function dentroDelRepositorio(dir: string): boolean {
  const relativa = path.relative(RAIZ_REPOSITORIO, path.resolve(dir));
  return relativa === "" || (!relativa.startsWith("..") && !path.isAbsolute(relativa));
}

async function evaluarUnaVez(o: Opciones): Promise<void> {
  if (dentroDelRepositorio(o.dir))
    throw new UsoIncorrecto("Me niego a escribir dentro del repositorio.");
  const umbrales =
    o.umbrales === undefined
      ? UMBRALES_INICIALES
      : leerUmbrales(await readFile(o.umbrales, "utf8"));
  await mkdir(o.dir, { recursive: true });
  const contenedor = (servicio: string) => `${o.proyecto}-${servicio}-1`;
  const [registroApp, registroKeycloak, ca, ...estados] = await Promise.all([
    docker(["logs", "--since", o.ventana, contenedor("app")]),
    docker(["logs", "--since", o.ventana, contenedor("keycloak")]),
    raizCaddy(o),
    ...SERVICIOS.map((s) => docker(["inspect", "--format", ESTADO_Y_SALUD, contenedor(s)])),
  ]);
  const sondaEstado = await sonda(ca);
  const caidosAhora = SERVICIOS.filter((_, i) => estadoContenedor(estados[i]) === "caido");
  const caidos = sondaEstado === 401 ? caidosAhora : [...caidosAhora, "sonda"];
  const csv = path.join(o.dir, `recuentos-${o.proyecto}.csv`);
  const anterior = await readFile(csv, "utf8").catch(() => "");
  const recuentos = contarSenales(lineas(registroApp), lineas(registroKeycloak));
  const alertas = evaluar(
    { recuentos, sondaEstado, caidosAhora: caidos, caidosAntes: caidosDeUltimaFila(anterior) },
    umbrales,
  );
  const fila = filaCsv({
    fecha: new Date().toISOString(),
    proyecto: o.proyecto,
    recuentos,
    sondaEstado,
    caidos,
    alertas: alertas.length,
  });
  console.log(CABECERA_CSV);
  console.log(fila);
  console.log(alertas.length === 0 ? "Sin alertas." : mensajeAviso(o.proyecto, alertas));
  if (o.simulacro) return;
  await appendFile(csv, `${anterior === "" ? `${CABECERA_CSV}\n` : ""}${fila}\n`, "utf8");
  if (alertas.length > 0) await avisar(mensajeAviso(o.proyecto, alertas));
}

async function avisar(mensaje: string): Promise<void> {
  await ejecutar(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      // Solo para este proceso y este script del repositorio; no cambia la política del equipo.
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      path.join(AQUI, "avisar.ps1"),
      "-Mensaje",
      mensaje,
    ],
    { windowsHide: true },
  );
}

class UsoIncorrecto extends Error {}

async function principal(): Promise<void> {
  let opciones: Opciones;
  try {
    opciones = leerOpciones(process.argv.slice(2));
  } catch (error) {
    throw new UsoIncorrecto(error instanceof Error ? error.message : "Opciones no válidas.");
  }
  await evaluarUnaVez(opciones);
}

principal().catch((error: unknown) => {
  // Hacia fuera, mensaje genérico salvo los errores de uso, que escribe este script sin datos.
  console.error(
    error instanceof UsoIncorrecto
      ? error.message
      : "El vigilante no pudo completar la evaluación.",
  );
  process.exitCode = 1;
});
