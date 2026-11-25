// Lógica pura del vigilante de monitorización (Parte 9, B1; docs/monitorizacion.md, secciones 2 y 4).
// Recibe líneas de registro y devuelve solo números: nunca guarda, devuelve ni muestra una línea, un
// nombre, una IP, un token ni un identificador (sección 2.3). Sin dependencias y sin E/S: la parte que
// llama a Docker, hace la sonda y escribe el CSV está en vigilar.ts.

/** Recuentos por señal en una ventana. Solo números enteros. */
export interface Recuentos {
  /** Líneas del registrador de peticiones con estado 5xx, en cualquier ruta. */
  readonly http5xx: number;
  /** Eventos internos error_interno, error_pool_base_de_datos y auditoria_fallida. */
  readonly interno: number;
  /** Líneas del registrador con estado 429. */
  readonly respuestas429: number;
  /** Eventos internos limite_superado, de cualquier límite. */
  readonly limiteSuperado: number;
  /** Eventos internos limite_superado del límite diario de escrituras. */
  readonly limiteEscriturasDia: number;
  /** Líneas del registrador con 401 en /mcp, salvo el GET /mcp 401 del healthcheck. */
  readonly autenticacion401: number;
  /** Eventos internos token_rechazado. */
  readonly tokenRechazado: number;
  /** Líneas LOGIN_ERROR del registro de Keycloak (solo se cuentan). */
  readonly loginError: number;
}

const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");
// «MÉTODO [SUJETO] RUTA ESTADO …» (formatRequestLogLine de mcp-use 2.12.3). El sujeto lo elige quien llama:
// se toma la primera ruta seguida de un estado y cada línea cuenta como mucho una vez.
const PETICION = /^\S+(?: .*?)? (\/\S*) (\d{3})(?: |$)/;
// El healthcheck de la imagen (src/healthcheck.ts) hace GET /mcp sin token cada 30 s, y la sonda también.
const HEALTHCHECK = /^GET \/mcp 401 \d+ms$/;
const LOGIN_ERROR = 'type="LOGIN_ERROR"';
const EVENTOS_INTERNOS = new Set([
  "error_interno",
  "error_pool_base_de_datos",
  "auditoria_fallida",
]);

type Contador = { -readonly [K in keyof Recuentos]: number };

export function contarSenales(
  lineasApp: readonly string[],
  lineasKeycloak: readonly string[],
): Recuentos {
  const r: Contador = {
    http5xx: 0,
    interno: 0,
    respuestas429: 0,
    limiteSuperado: 0,
    limiteEscriturasDia: 0,
    autenticacion401: 0,
    tokenRechazado: 0,
    loginError: 0,
  };
  for (const cruda of lineasApp) contarLineaApp(cruda.replace(ANSI, "").trim(), r);
  r.loginError = lineasKeycloak.filter((linea) => linea.includes(LOGIN_ERROR)).length;
  return r;
}

function contarLineaApp(linea: string, r: Contador): void {
  const evento = eventoInterno(linea);
  if (evento !== undefined) {
    contarEvento(evento, r);
    return;
  }
  const peticion = PETICION.exec(linea);
  if (peticion === null) return;
  const ruta = peticion[1];
  const estado = Number(peticion[2]);
  if (estado >= 500) r.http5xx += 1;
  else if (estado === 429) r.respuestas429 += 1;
  else if (estado === 401 && ruta === "/mcp" && !HEALTHCHECK.test(linea)) r.autenticacion401 += 1;
}

interface Evento {
  readonly evento: string;
  readonly limite: unknown;
}

// Solo una línea que es entera un objeto JSON con «evento» es un evento interno (writeInternalLog).
function eventoInterno(linea: string): Evento | undefined {
  if (!linea.startsWith("{")) return undefined;
  let valor: unknown;
  try {
    valor = JSON.parse(linea);
  } catch {
    return undefined;
  }
  if (typeof valor !== "object" || valor === null) return undefined;
  const { evento, limite } = valor as { evento?: unknown; limite?: unknown };
  return typeof evento === "string" ? { evento, limite } : undefined;
}

function contarEvento({ evento, limite }: Evento, r: Contador): void {
  if (EVENTOS_INTERNOS.has(evento)) r.interno += 1;
  else if (evento === "token_rechazado") r.tokenRechazado += 1;
  else if (evento === "limite_superado") {
    r.limiteSuperado += 1;
    if (limite === "escrituras_dia") r.limiteEscriturasDia += 1;
  }
}

/** Estado de un contenedor a partir de `docker inspect --format '{{.State.Status}} <salud o none>'`. */
export function estadoContenedor(salida: string | undefined): "ok" | "caido" {
  const [estado, salud] = (salida ?? "").trim().split(/\s+/);
  return estado === "running" && (salud === "healthy" || salud === "none") ? "ok" : "caido";
}

/** Umbrales por ventana (sección 2.2). Punto de partida: se ajustan en un JSON, no en el código. */
export interface Umbrales {
  readonly errores5xx: number;
  readonly respuestas429: number;
  readonly escriturasDia: number;
  readonly autenticacion: number;
  readonly loginError: number;
}

export const UMBRALES_INICIALES: Umbrales = {
  errores5xx: 1,
  respuestas429: 5,
  escriturasDia: 1,
  autenticacion: 10,
  loginError: 5,
};

export interface Evaluacion {
  readonly recuentos: Recuentos;
  /** Estado HTTP de la sonda https://localhost/mcp; 0 si no respondió. */
  readonly sondaEstado: number;
  /** Servicios caídos en esta evaluación (y «sonda» si no respondió 401). */
  readonly caidosAhora: readonly string[];
  /** Servicios caídos en la evaluación anterior (última fila del CSV). */
  readonly caidosAntes: readonly string[];
}

/** Alertas que tocan en esta ventana: solo el nombre de la señal y un número. */
export function evaluar(e: Evaluacion, u: Umbrales): string[] {
  const alertas: string[] = [];
  // Dos evaluaciones seguidas: un reinicio normal (restart: unless-stopped) no avisa.
  for (const servicio of e.caidosAhora) {
    if (e.caidosAntes.includes(servicio)) alertas.push(`Servicio caído: ${servicio}`);
  }
  const r = e.recuentos;
  const errores = r.http5xx + r.interno + (e.sondaEstado >= 500 ? 1 : 0);
  if (errores >= u.errores5xx) alertas.push(`5xx: ${String(errores)}`);
  // Cada 429 deja una línea del registrador y un evento limite_superado: se toma el mayor.
  const demasiadas = Math.max(r.respuestas429, r.limiteSuperado);
  if (demasiadas >= u.respuestas429) alertas.push(`429: ${String(demasiadas)}`);
  if (r.limiteEscriturasDia >= u.escriturasDia) {
    alertas.push(`429 de escrituras diarias: ${String(r.limiteEscriturasDia)}`);
  }
  const autenticacion = r.autenticacion401 + r.tokenRechazado;
  if (autenticacion >= u.autenticacion) alertas.push(`Autenticación: ${String(autenticacion)}`);
  if (r.loginError >= u.loginError) {
    alertas.push(`Inicios de sesión fallidos: ${String(r.loginError)}`);
  }
  return alertas;
}

/** Texto de la notificación: el proyecto y las alertas (nombres de señales y números). */
export function mensajeAviso(proyecto: Proyecto, alertas: readonly string[]): string {
  return `${proyecto}: ${alertas.join("; ")}`;
}

// Fichero de recuentos (sección 2.3): solo fecha, proyecto, números y nombres de servicios conocidos.
export const CABECERA_CSV =
  "fecha,proyecto,http_5xx,interno,respuestas_429,limite_superado,limite_escrituras_dia," +
  "autenticacion_401,token_rechazado,login_error,sonda_estado,caidos,alertas";

/** Servicios que pueden figurar como caídos; «sonda» es la comprobación HTTPS desde Windows. */
export const SERVICIOS = ["caddy", "app", "keycloak", "db"] as const;
const CAIDOS_ADMITIDOS: ReadonlySet<string> = new Set([...SERVICIOS, "sonda"]);
const COLUMNA_CAIDOS = CABECERA_CSV.split(",").indexOf("caidos");

export interface Fila {
  readonly fecha: string;
  readonly proyecto: Proyecto;
  readonly recuentos: Recuentos;
  readonly sondaEstado: number;
  readonly caidos: readonly string[];
  readonly alertas: number;
}

export function filaCsv(f: Fila): string {
  const r = f.recuentos;
  return [
    f.fecha,
    f.proyecto,
    r.http5xx,
    r.interno,
    r.respuestas429,
    r.limiteSuperado,
    r.limiteEscriturasDia,
    r.autenticacion401,
    r.tokenRechazado,
    r.loginError,
    f.sondaEstado,
    f.caidos.filter((s) => CAIDOS_ADMITIDOS.has(s)).join("|"),
    f.alertas,
  ].join(",");
}

/** Caídos de la evaluación anterior, leídos de la última fila del CSV; solo nombres conocidos. */
export function caidosDeUltimaFila(csv: string): string[] {
  const filas = csv.split(/\r?\n/).filter((fila) => fila !== "" && fila !== CABECERA_CSV);
  const ultima = filas.at(-1);
  if (ultima === undefined) return [];
  const columna = ultima.split(",")[COLUMNA_CAIDOS] ?? "";
  return columna.split("|").filter((s) => CAIDOS_ADMITIDOS.has(s));
}

/** Proyectos de Docker Compose que se pueden vigilar. No hay valor por defecto. */
export const PROYECTOS = ["mcp-app-produccion", "mcp-app-pruebas"] as const;
export type Proyecto = (typeof PROYECTOS)[number];

export interface Opciones {
  readonly proyecto: Proyecto;
  /** Ventana de `docker logs --since`, por ejemplo 5m. */
  readonly ventana: string;
  /** Carpeta fuera del repositorio para el CSV y la raíz de la autoridad local de Caddy. */
  readonly dir: string;
  /** JSON opcional con los umbrales que cambian. */
  readonly umbrales: string | undefined;
  /** Solo muestra los recuentos: ni escribe el CSV ni avisa. */
  readonly simulacro: boolean;
}

const esProyecto = (valor: string | undefined): valor is Proyecto =>
  PROYECTOS.some((p) => p === valor);

export function leerOpciones(argv: readonly string[]): Opciones {
  let proyecto: string | undefined;
  let ventana = "5m";
  let dir = "C:/mcp-app-monitorizacion";
  let umbrales: string | undefined;
  let simulacro = false;
  for (let i = 0; i < argv.length; i += 1) {
    const opcion = argv[i];
    if (opcion === "--simulacro") simulacro = true;
    else if (opcion === "--proyecto") proyecto = argv[(i += 1)];
    else if (opcion === "--ventana") ventana = argv[(i += 1)] ?? "";
    else if (opcion === "--dir") dir = argv[(i += 1)] ?? "";
    else if (opcion === "--umbrales") umbrales = argv[(i += 1)];
    else throw new Error("Opción desconocida.");
  }
  if (!esProyecto(proyecto)) throw new Error(`Falta --proyecto (${PROYECTOS.join(" o ")}).`);
  if (!/^[0-9]{1,3}[smh]$/.test(ventana)) throw new Error("--ventana no válida (por ejemplo, 5m).");
  if (dir === "") throw new Error("--dir no válida.");
  return { proyecto, ventana, dir, umbrales, simulacro };
}

/** Umbrales de un JSON: solo claves conocidas y enteros positivos; el resto, los iniciales. */
export function leerUmbrales(json: string): Umbrales {
  const invalidos = new Error("Umbrales no válidos.");
  let valor: unknown;
  try {
    valor = JSON.parse(json);
  } catch {
    throw invalidos;
  }
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) throw invalidos;
  const resultado: { -readonly [K in keyof Umbrales]: number } = { ...UMBRALES_INICIALES };
  for (const [clave, numero] of Object.entries(valor)) {
    const conocida = CLAVES_UMBRALES.find((c) => c === clave);
    if (conocida === undefined || !Number.isInteger(numero) || Number(numero) <= 0) throw invalidos;
    resultado[conocida] = Number(numero);
  }
  return resultado;
}

const CLAVES_UMBRALES = Object.keys(UMBRALES_INICIALES) as (keyof Umbrales)[];
