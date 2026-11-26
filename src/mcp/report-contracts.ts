// Contratos Zod de las herramientas del informe mensual en Excel (Parte 13; S1, S3, S5, S6.8, S7):
// `generar_informe` y `descargar_informe`. Todos los objetos son estrictos: un campo desconocido invalida el
// mensaje. Ninguna entrada lleva propietario ni `tecnico_id` (la identidad sale del contexto autenticado del
// servidor); el filtro por técnico es siempre el ALIAS (D5). Ninguna salida lleva nombres de técnico,
// `tecnico_id` ni `subject`.
//
// Entrega del archivo (H8, opción A decidida por el responsable): `generar_informe` (modelo y App) devuelve SOLO
// confirmación y totales; el archivo viaja en `descargar_informe` (solo App), dentro de `_meta` y no en
// `content` ni en `structuredContent`, para que el modelo no lo reciba. El widget lo pasa a `app.downloadFile`.
// El archivo se genera en memoria y no se guarda.
import { z } from "zod";
import type { AuditChangeLog } from "../domain/audit-changes.ts";
import type { AuditLog } from "../domain/audit-log.ts";
import type { ReportService } from "../domain/monthly-report/report-service.ts";
import type { InternalLog } from "../observability/internal-log.ts";
import type { CurrentActor } from "./tool-scopes.ts";

export interface ReportToolDeps {
  readonly reportService: ReportService;
  readonly currentActor: CurrentActor;
  readonly audit: AuditLog;
  // Registro de cambios donde queda la auditoría de CADA generación y descarga (S6.8, V3): sin rastro no hay informe.
  readonly auditChanges: AuditChangeLog;
  readonly internalLog?: InternalLog;
  readonly now?: () => Date;
}

// Máximo de caracteres del motivo de Dirección (D2); coincide con el del dominio.
export const MAX_MOTIVO_INFORME = 500;

// Nombre de la vista del widget del informe (carpeta `views/informe-mensual/`).
export const INFORME_VIEW = "informe-mensual";

// Tipo MIME de un libro de Excel (.xlsx).
export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

// Clave de `_meta` con el archivo en base64 que devuelve `descargar_informe`.
export const INFORME_META_KEY = "archivo_base64";

const mes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Usa el formato AAAA-MM.");
const alias = z.string().regex(/^TEC-\d{4,}$/);
const horas = z.number().min(0);

// Mismos filtros para generar y para descargar: así los totales que ve el modelo y el archivo que baja la
// persona salen del mismo alcance.
export const informeEntrada = z.strictObject({
  mes,
  // Solo el responsable puede pedir «equipo»; sin indicarlo, es el propio informe (o el global para
  // Administración y el resumen para Dirección: lo decide la función de autorización, no esta entrada).
  ambito: z.enum(["propio", "equipo"]).optional(),
  // Filtro opcional por técnico, por ALIAS (nunca por tecnico_id).
  tecnico: alias.optional(),
  cliente_id: z.uuidv4().optional(),
  bloque_id: z.uuidv4().optional(),
  // Solo lo usa Dirección para pedir el detalle por técnico; queda auditado con este texto.
  motivo: z.string().trim().min(1).max(MAX_MOTIVO_INFORME).optional(),
});

// Lo único que recibe el modelo: confirmación y totales (S1, prueba 8).
export const generarInformeSalida = z.strictObject({
  mes,
  ambito: z.enum(["propio", "equipo", "global", "resumen"]),
  // false cuando el informe solo lleva el resumen (Dirección sin motivo): el Registro va vacío.
  detalle: z.boolean(),
  sesiones: z.number().int().min(0),
  total_horas_imputadas: horas,
  total_horas_reales: horas,
  horas_sin_presupuesto: horas,
});

// Lo que sabe el widget del archivo; los bytes van aparte, en `_meta[INFORME_META_KEY]`.
export const descargarInformeSalida = z.strictObject({
  nombre_archivo: z.string().regex(/^informe-\d{4}-\d{2}\.xlsx$/),
  tipo_mime: z.literal(XLSX_MIME),
  tamano_bytes: z.number().int().min(1),
});

export const descargarInformeMeta = z.strictObject({
  [INFORME_META_KEY]: z.string().min(1),
});

export type InformeEntrada = z.infer<typeof informeEntrada>;
export type GenerarInformeSalida = z.infer<typeof generarInformeSalida>;
export type DescargarInformeSalida = z.infer<typeof descargarInformeSalida>;
