// Herramienta generar_informe (Parte 13, T6; S1, S3, S6.8), visible para el modelo y para la App; abre el
// widget «Informe mensual». Construye el informe del mes dentro del ámbito del rol (lo decide el servicio con la
// función de autorización, no esta herramienta) y devuelve al modelo SOLO la confirmación y los totales: nunca
// filas, nombres ni alias. El archivo lo entrega `descargar_informe` (solo App). Cada generación queda auditada.
import {
  generarInformeSalida,
  INFORME_VIEW,
  informeEntrada,
  type ReportToolDeps,
} from "../report-contracts.ts";
import { toolError } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { SCOPE_READ, type TaskServer } from "../tool-scopes.ts";
import {
  auditReport,
  describeReport,
  toReportOutput,
  toReportRequest,
} from "./report-projection.ts";

// CSP del widget: ningún dominio externo (se declara aunque coincida con el valor por defecto, CLAUDE.md).
export const REPORT_VIEW_CSP = {
  connectDomains: [],
  resourceDomains: [],
  frameDomains: [],
  baseUriDomains: [],
} as const satisfies Record<string, readonly string[]>;

// Ningún permiso del sandbox: ni cámara, ni micrófono, ni ubicación, ni portapapeles.
export const REPORT_VIEW_PERMISSIONS = {} as const;

export function registerGenerateReport(server: TaskServer, deps: ReportToolDeps) {
  claimToolName(server, "generar_informe");
  return server.tool(
    {
      name: "generar_informe",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_READ] }],
      description:
        "Prepara el informe mensual de horas dentro del ámbito del rol y abre «Informe mensual», donde se " +
        "descarga el Excel. Solo devuelve la confirmación y los totales: el archivo no pasa por el modelo. " +
        "Dirección recibe solo el resumen salvo que indique un motivo, que queda registrado.",
      inputSchema: informeEntrada,
      outputSchema: generarInformeSalida,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      view: {
        name: INFORME_VIEW,
        csp: {
          connectDomains: [...REPORT_VIEW_CSP.connectDomains],
          resourceDomains: [...REPORT_VIEW_CSP.resourceDomains],
          frameDomains: [...REPORT_VIEW_CSP.frameDomains],
          baseUriDomains: [...REPORT_VIEW_CSP.baseUriDomains],
        },
        permissions: { ...REPORT_VIEW_PERMISSIONS },
      },
    },
    async (args, ctx) => {
      try {
        const model = await deps.reportService.buildMonthlyReport(
          await deps.currentActor(ctx),
          toReportRequest(args),
        );
        // Sin rastro no hay datos: si la auditoría falla, la herramienta falla y no devuelve los totales.
        await auditReport(deps, ctx, "generar", args, model);
        const salida = toReportOutput(model);
        return {
          content: [{ type: "text", text: describeReport(salida) }],
          structuredContent: salida,
        };
      } catch (error) {
        return toolError(error, deps.internalLog === undefined ? {} : { log: deps.internalLog });
      }
    },
  );
}
