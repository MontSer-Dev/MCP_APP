// Rutas web de la descarga del informe (cierre de la Parte 13). Claude Desktop no deja guardar archivos desde un widget,
// así que el Excel se entrega por un enlace que se abre en el navegador de verdad:
//   GET /descargas/<código>  → comprueba que el permiso vive y redirige a Keycloak (inicio de sesión con PKCE; si ya hay
//                              sesión, no pide la contraseña).
//   GET /descargas/retorno   → Keycloak devuelve a la persona: el servidor comprueba quién es, gasta el permiso, genera
//                              el .xlsx y lo entrega como descarga.
// Son rutas SIN la cabecera Authorization (la abre el navegador); su protección es el permiso de un solo uso y que la
// persona que inicia sesión sea la que pidió el informe (src/mcp/report-download.ts). Todas las respuestas son textos
// fijos y genéricos (no se sabe si un permiso existió, caducó o se gastó), con Cache-Control: no-store, nosniff y
// Referrer-Policy: no-referrer, y cuentan en un límite por dirección. Nada de detalle sale por la red: el motivo real va al
// registro interno sin el código ni el estado. Sin HTML (solo texto plano) para no tener nada que inyectar.
import type { TaskServer } from "../mcp/tool-scopes.ts";
import type { InternalLog } from "../observability/internal-log.ts";
import type { ReportGrantPayload, ReportDownloads } from "../mcp/report-download.ts";
import type { DownloadGrants } from "../security/download-grants.ts";
import type { DownloadLogin } from "../security/download-login.ts";
import { createRateLimiter } from "./rate-limiter.ts";

export interface DownloadRouteDeps {
  readonly grants: Pick<DownloadGrants<ReportGrantPayload>, "peek">;
  readonly login: DownloadLogin;
  readonly downloads: ReportDownloads;
  readonly internalLog?: InternalLog;
  // Peticiones por minuto y dirección a estas rutas (por defecto 30).
  readonly limitPerMinute?: number;
  readonly now?: () => number;
}

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
// Solo estos nombres salen en Content-Disposition (los fija el servidor, nunca la persona).
const FILENAME = /^informe-\d{4}-\d{2}\.xlsx$/;
const CODE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

const SAFE_HEADERS: Readonly<Record<string, string>> = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

function text(status: number, body: string, extra: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { ...SAFE_HEADERS, "content-type": "text/plain; charset=utf-8", ...extra },
  });
}

const NOT_FOUND = "Enlace no válido o caducado.";
const FORBIDDEN = "No se puede entregar este archivo.";
const FAILED = "No se pudo preparar la descarga. Inténtalo de nuevo.";
const BUSY = "El servicio no está disponible ahora. Inténtalo de nuevo más tarde.";
const TOO_MANY = "Demasiadas peticiones. Inténtalo de nuevo en unos segundos.";

export function registerDownloadRoutes(server: TaskServer, deps: DownloadRouteDeps): void {
  const limiter = createRateLimiter({
    limit: deps.limitPerMinute ?? 30,
    windowMs: 60_000,
    ...(deps.now === undefined ? {} : { now: deps.now }),
  });
  // Detrás de Caddy, la dirección real viene en X-Forwarded-For (Caddy la reescribe para clientes no fiables).
  const keyOf = (forwarded: string | undefined): string =>
    forwarded?.split(",")[0]?.trim().slice(0, 64) || "sin-direccion";
  const log = (event: string): void => {
    deps.internalLog?.({ evento: event });
  };

  // `retorno` se registra ANTES que la ruta con parámetro: no es un código válido (no tiene 43 caracteres).
  server.get("/descargas/retorno", async (c) => {
    const decision = limiter.hit(keyOf(c.req.header("x-forwarded-for")));
    if (!decision.allowed) {
      return text(429, TOO_MANY, { "retry-after": String(decision.retryAfterSeconds) });
    }
    // Con parámetros repetidos se toma solo el primero.
    const state = c.req.query("state");
    const code = c.req.query("code");
    try {
      const done = await deps.login.finish({ state, code });
      if (done === null) return text(403, FORBIDDEN);
      const delivered = await deps.downloads.deliver(done.grantCode, done.identity);
      if (delivered === null) return text(403, FORBIDDEN);
      if (!FILENAME.test(delivered.filename)) {
        log("descarga_nombre_no_valido");
        return text(500, FAILED);
      }
      return new Response(new Uint8Array(delivered.bytes), {
        status: 200,
        headers: {
          ...SAFE_HEADERS,
          "content-type": XLSX_MIME,
          "content-disposition": `attachment; filename="${delivered.filename}"`,
          "content-length": String(delivered.bytes.length),
        },
      });
    } catch {
      log("descarga_fallo_interno");
      return text(500, FAILED);
    }
  });

  server.get("/descargas/:codigo", (c) => {
    const decision = limiter.hit(keyOf(c.req.header("x-forwarded-for")));
    if (!decision.allowed) {
      return text(429, TOO_MANY, { "retry-after": String(decision.retryAfterSeconds) });
    }
    const grantCode = c.req.param("codigo");
    // Mismo mensaje para un código inventado, caducado o ya gastado: no se revela si existió.
    if (!CODE_PATTERN.test(grantCode) || deps.grants.peek(grantCode) === null) {
      return text(404, NOT_FOUND);
    }
    try {
      const { location } = deps.login.begin(grantCode);
      return new Response(null, { status: 302, headers: { ...SAFE_HEADERS, location } });
    } catch {
      log("descarga_inicio_de_sesion_no_disponible");
      return text(503, BUSY);
    }
  });
}
