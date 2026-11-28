// Herramienta descargar_informe (Parte 13, T6; cierre de la Parte 13), SOLO App. Claude Desktop no deja guardar
// archivos desde un widget, así que ya no entrega el Excel: pide un ENLACE de un solo uso (un minuto) ligado a quien lo
// pide. El archivo se genera al abrir el enlace en el navegador, tras comprobar con el inicio de sesión que es la misma
// persona (src/http/download-route.ts), y se audita entonces. Aquí no se genera ni se guarda ningún archivo. La
// visibilidad solo-App es una promesa del host, no un control: cada llamada vuelve a autorizar con la identidad, el
// scope y el rol vigentes.
import {
  descargarInformeSalida,
  informeEntrada,
  type ReportToolDeps,
} from "../report-contracts.ts";
import { toolError } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { SCOPE_READ, type TaskServer } from "../tool-scopes.ts";

export function registerDownloadReport(server: TaskServer, deps: ReportToolDeps) {
  claimToolName(server, "descargar_informe");
  return server.tool(
    {
      name: "descargar_informe",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_READ] }],
      description:
        "Prepara la descarga del Excel del informe mensual (hojas Registro y Resumen) y devuelve un enlace de un " +
        "solo uso que caduca en un minuto. El archivo no se genera hasta abrir el enlace en el navegador, donde se " +
        "comprueba que es la misma persona; no pasa por el modelo ni se guarda. Cada descarga queda registrada.",
      inputSchema: informeEntrada,
      outputSchema: descargarInformeSalida,
      visibility: "app",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args, ctx) => {
      try {
        const { code, expiresInS } = await deps.downloads.issue(await deps.currentActor(ctx), args);
        const salida = {
          nombre: `informe-${args.mes}.xlsx`,
          enlace: `${deps.publicBaseUrl}/descargas/${code}`,
          caduca_en_s: expiresInS,
        };
        return {
          content: [{ type: "text", text: "Enlace de descarga preparado." }],
          structuredContent: descargarInformeSalida.parse(salida),
        };
      } catch (error) {
        return toolError(error, deps.internalLog === undefined ? {} : { log: deps.internalLog });
      }
    },
  );
}
