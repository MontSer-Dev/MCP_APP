// Descarga del informe por enlace de un solo uso (cierre de la Parte 13). Claude Desktop no deja guardar archivos desde
// un widget (ni por `ui/download-file` ni con un enlace sobre un Blob), así que el Excel se entrega por un enlace que se
// abre en el navegador de verdad. Dos pasos, con la autorización decidida SIEMPRE por la función de autorización:
//  - `issue` (al pulsar «Descargar Excel», por MCP con el token): comprueba el permiso y que la petición es válida
//    (construyendo el modelo, sin escribir el archivo) y guarda un permiso de corta duración ligado a QUIÉN lo pidió. El
//    archivo no se genera ni se guarda.
//  - `deliver` (al abrir el enlace, con el inicio de sesión en el navegador ya hecho): gasta el permiso (un solo uso,
//    también si algo falla), comprueba que la persona es la misma, genera el .xlsx con los datos de ESE momento y deja
//    la auditoría. Sin rastro no hay datos: si la auditoría falla, el error sube y no se entrega nada.
// Otra persona que abra el enlace recibe `null` y el permiso queda gastado. El rol se conserva el del momento de pedirlo
// (el enlace dura un minuto). Sin parámetros de propiedad ni estado fuera de las funciones.
import type { Role } from "../domain/authorization.ts";
import type { HoursActor } from "../domain/hours/hours-types.ts";
import type { ReportService } from "../domain/monthly-report/report-service.ts";
import type { AuditChangeLog } from "../domain/audit-changes.ts";
import type { DownloadGrants } from "../security/download-grants.ts";
import { WorkbookLimitError, writeWorkbook } from "../xlsx/xlsx-writer.ts";
import { DomainError } from "../domain/errors.ts";
import type { InformeEntrada } from "./report-contracts.ts";
import { auditReportAs, toReportRequest } from "./tools/report-projection.ts";
import { toWorkbook } from "./tools/report-workbook.ts";

export interface ReportGrantPayload {
  readonly args: InformeEntrada;
  readonly role: Role | null;
}

export interface VerifiedIdentity {
  readonly issuer: string;
  readonly subject: string;
}

export interface ReportDownloadsDeps {
  readonly grants: DownloadGrants<ReportGrantPayload>;
  readonly reportService: ReportService;
  readonly auditChanges: AuditChangeLog;
  // (emisor, subject) → identificador interno, el mismo que usa el servidor para el token (traducción de identidad).
  readonly resolveInternalId: (identity: VerifiedIdentity) => Promise<string>;
  readonly now?: () => Date;
  // Cuánto dura el enlace; el almacén de permisos debe usar el mismo valor.
  readonly ttlSeconds: number;
}

export interface IssuedDownload {
  readonly code: string;
  readonly expiresInS: number;
}

export interface DeliveredReport {
  readonly filename: string;
  readonly bytes: Uint8Array;
}

export interface ReportDownloads {
  issue(actor: HoursActor, args: InformeEntrada): Promise<IssuedDownload>;
  deliver(code: string, identity: VerifiedIdentity): Promise<DeliveredReport | null>;
}

export function createReportDownloads(deps: ReportDownloadsDeps): ReportDownloads {
  return {
    async issue(actor, args) {
      // Construir el modelo comprueba el permiso (acción «informe»), el ámbito, los filtros y los límites ahora, no al
      // abrir el enlace. El modelo se descarta: no se guarda nada.
      await deps.reportService.buildMonthlyReport(actor, toReportRequest(args));
      const code = deps.grants.create(actor.id, { args, role: actor.role });
      return { code, expiresInS: deps.ttlSeconds };
    },

    async deliver(code, identity) {
      // Se gasta el permiso antes de nada: un enlace usado por quien no es, o que falla, no se puede reintentar.
      const grant = deps.grants.consume(code);
      if (grant === null) return null;
      const internalId = await deps.resolveInternalId(identity);
      if (internalId !== grant.owner) return null;
      const actor: HoursActor = { id: grant.owner, role: grant.payload.role };
      const model = await deps.reportService.buildMonthlyReport(
        actor,
        toReportRequest(grant.payload.args),
      );
      let bytes: Uint8Array;
      try {
        bytes = await writeWorkbook(toWorkbook(model));
      } catch (error) {
        if (error instanceof WorkbookLimitError) {
          throw new DomainError(
            "entrada_invalida",
            "El informe tiene demasiadas filas. Acótalo por técnico, cliente o bloque.",
          );
        }
        throw error;
      }
      // Sin rastro no hay datos: si la auditoría falla, el error sube y no se entrega el archivo.
      await auditReportAs(deps, actor, "descargar", grant.payload.args, model);
      return { filename: `informe-${model.month}.xlsx`, bytes };
    },
  };
}
