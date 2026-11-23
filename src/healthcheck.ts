// Healthcheck de la imagen de producción (Parte 8, B1). La imagen distroless no tiene shell ni curl, así que
// es un script de Node (que ejecuta TypeScript directamente). El servidor está vivo si contesta por HTTP con
// un estado menor que 500: sin token responde 401, y un 403 por la cabecera Host también demuestra que está
// escuchando. Los GET no gastan cupo de peticiones. Solo mira el código de estado: ni datos ni tokens.
const TIMEOUT_MS = 3000;
const port = /^\d{1,5}$/.test(process.env.PORT ?? "") ? (process.env.PORT ?? "3000") : "3000";

try {
  const respuesta = await fetch(`http://127.0.0.1:${port}/mcp`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  process.exitCode = respuesta.status < 500 ? 0 : 1;
} catch {
  process.exitCode = 1;
}
