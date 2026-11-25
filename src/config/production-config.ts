// Reglas de producción (Parte 8, C2; S2.6, S3.4; decisión L17). Con NODE_ENV=production, que la imagen fija
// siempre, el servidor no arranca con una configuración de desarrollo:
// - PERSISTENCE tiene que ser postgres (en memoria, los datos se perderían al reiniciar);
// - el emisor de los tokens, la URL del recurso y la URL pública del servidor (MCP_URL, que mcp-use usa para
//   las vistas y de la que Claude calcula el dominio del widget) tienen que ser https;
// - ALLOWED_ORIGINS se fija a mano y todos sus orígenes son https (los de por defecto son de desarrollo);
// - MCP_USE_LOG_LEVEL, si se fija, vale `info` (Parte 9, B1): en `debug` o `trace` el registrador de mcp-use
//   añade entradas, salidas y cuerpos de las peticiones, con contenido de tareas.
// Se comprueba después de validar el formato de cada variable en su propio módulo. El error nombra la
// variable y nunca repite el valor recibido. Fuera de producción no exige nada.
// Durante la compilación tampoco: `mcp-use build` fija NODE_ENV=production y MCP_USE_PHASE=build, e importa
// index.ts solo para leer las herramientas y las vistas, sin servir peticiones (la imagen se compila con
// valores sintéticos en memoria; L19).
type Env = Readonly<Record<string, string | undefined>>;

const notConfigured = (variable: string): Error =>
  new Error(`El servidor no está configurado: ${variable}.`);

const isHttps = (valor: string | undefined): boolean =>
  valor !== undefined && URL.canParse(valor) && new URL(valor).protocol === "https:";

export function assertProductionReady(env: Env): void {
  if (env.NODE_ENV !== "production" || env.MCP_USE_PHASE === "build") return;
  if (env.PERSISTENCE !== "postgres") throw notConfigured("PERSISTENCE");
  if (!isHttps(env.OAUTH_ISSUER)) throw notConfigured("OAUTH_ISSUER");
  if (!isHttps(env.MCP_RESOURCE_URL)) throw notConfigured("MCP_RESOURCE_URL");
  if (!isHttps(env.MCP_URL)) throw notConfigured("MCP_URL");
  const origenes = (env.ALLOWED_ORIGINS ?? "").split(",").map((origen) => origen.trim());
  if (env.ALLOWED_ORIGINS === undefined || !origenes.every(isHttps)) {
    throw notConfigured("ALLOWED_ORIGINS");
  }
  const nivel = env.MCP_USE_LOG_LEVEL;
  if (nivel !== undefined && nivel !== "" && nivel !== "info") {
    throw notConfigured("MCP_USE_LOG_LEVEL");
  }
}
