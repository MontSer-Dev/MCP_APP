// Herramienta descargar_informe (Parte 13, T6; S1, S5, S6.8, S7), SOLO App. Construye el MISMO modelo que
// `generar_informe` para la misma petición, lo escribe como .xlsx EN MEMORIA y lo entrega en base64 únicamente en
// `_meta` (el widget lo pasa a `app.downloadFile`): ni `content` ni `structuredContent` llevan el archivo, para
// que el modelo no lo reciba. La visibilidad solo-App es una promesa del host, no un control: cada llamada vuelve
// a autorizar con la identidad, el scope y el rol vigentes (no hay enlace que reutilizar) y queda auditada. El
// archivo nunca se guarda: ni en disco ni en memoria compartida.
import { DomainError } from "../../domain/errors.ts";
import { WorkbookLimitError, writeWorkbook } from "../../xlsx/xlsx-writer.ts";
import {
  descargarInformeSalida,
  INFORME_META_KEY,
  informeEntrada,
  type ReportToolDeps,
  XLSX_MIME,
} from "../report-contracts.ts";
import { toolError } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { SCOPE_READ, type TaskServer } from "../tool-scopes.ts";
import { auditReport, toReportRequest } from "./report-projection.ts";
import { toWorkbook } from "./report-workbook.ts";

export function registerDownloadReport(server: TaskServer, deps: ReportToolDeps) {
  claimToolName(server, "descargar_informe");
  return server.tool(
    {
      name: "descargar_informe",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_READ] }],
      description:
        "Genera el Excel del informe mensual (hojas Registro y Resumen) y lo entrega a la App para su " +
        "descarga. El archivo solo viaja en _meta y no se guarda. Cada descarga queda registrada.",
      inputSchema: informeEntrada,
      outputSchema: descargarInformeSalida,
      visibility: "app",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args, ctx) => {
      try {
        const model = await deps.reportService.buildMonthlyReport(
          await deps.currentActor(ctx),
          toReportRequest(args),
        );
        const bytes = await writeWorkbookOrReject(toWorkbook(model));
        // Sin rastro no hay datos: si la auditoría falla, no se devuelve el archivo.
        await auditReport(deps, ctx, "descargar", args, model);
        const salida = {
          nombre_archivo: `informe-${model.month}.xlsx`,
          tipo_mime: XLSX_MIME,
          tamano_bytes: bytes.length,
        };
        return {
          content: [{ type: "text", text: "Informe preparado." }],
          structuredContent: descargarInformeSalida.parse(salida),
          _meta: { [INFORME_META_KEY]: Buffer.from(bytes).toString("base64") },
        };
      } catch (error) {
        return toolError(error, deps.internalLog === undefined ? {} : { log: deps.internalLog });
      }
    },
  );
}

// Un libro que supera los límites del escritor (filas, celdas) se rechaza con un mensaje claro, sin archivo.
async function writeWorkbookOrReject(workbook: ReturnType<typeof toWorkbook>): Promise<Uint8Array> {
  try {
    return await writeWorkbook(workbook);
  } catch (error) {
    if (error instanceof WorkbookLimitError) {
      throw new DomainError(
        "entrada_invalida",
        "El informe tiene demasiadas filas. Acótalo por técnico, cliente o bloque.",
      );
    }
    throw error;
  }
}
