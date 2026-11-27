// Proyecciones de las herramientas del informe (Parte 13, T6; S1, S3, S6.8, D1, D2): de la entrada de la
// herramienta a la petición del servicio, del modelo del informe a lo único que ve el modelo de IA (totales) y la
// auditoría de cada generación y descarga. Nada de lo que sale lleva filas, nombres, `tecnico_id` ni `subject`.
import type { ChangeValues } from "../../domain/audit-changes.ts";
import type { ReportModel, ReportRequest } from "../../domain/monthly-report/report-model.ts";
import type { GenerarInformeSalida, InformeEntrada, ReportToolDeps } from "../report-contracts.ts";
import type { ToolAuthContext } from "../tool-scopes.ts";

// Traduce la entrada de la herramienta a la petición del servicio. El alias del técnico es un filtro, no una
// identidad: quién pide sale siempre del contexto autenticado.
export function toReportRequest(args: InformeEntrada): ReportRequest {
  return {
    month: args.mes,
    ...(args.ambito === undefined ? {} : { scope: args.ambito }),
    ...(args.tecnico === undefined ? {} : { technicianAlias: args.tecnico }),
    ...(args.cliente_id === undefined ? {} : { clientId: args.cliente_id }),
    ...(args.bloque_id === undefined ? {} : { blockId: args.bloque_id }),
    ...(args.motivo === undefined ? {} : { reason: args.motivo }),
  };
}

// Lo único que recibe el modelo: confirmación y totales (S1, prueba 8).
export function toReportOutput(model: ReportModel): GenerarInformeSalida {
  return {
    mes: model.month,
    ambito: model.scope,
    detalle: model.detail,
    sesiones: model.totals.sessionCount,
    total_horas_imputadas: model.totals.totalImputedHours,
    total_horas_reales: model.totals.totalRealHours,
    horas_sin_presupuesto: model.totals.withoutBudgetHours,
  };
}

export function describeReport(output: GenerarInformeSalida): string {
  const resumen = output.detalle
    ? ""
    : " Solo resumen: el detalle por técnico exige indicar un motivo.";
  return (
    `Informe de ${output.mes} preparado: ${String(output.sesiones)} sesiones, ` +
    `${String(output.total_horas_imputadas)} h imputadas (${String(output.total_horas_reales)} h reales), ` +
    `${String(output.horas_sin_presupuesto)} h sin presupuesto.${resumen}`
  );
}

export type ReportOperation = "generar" | "descargar";

// Auditoría de CADA generación y descarga (S6.8, V3), en el registro de cambios con la acción y el recurso que ya
// admite la base (`consultar_detalle` / `consulta`): quién (id interno), mes, ámbito aplicado, filtros usados,
// totales y si fue generar o descargar. NUNCA filas, nombres ni el texto del motivo (de eso se ocupa el servicio
// de horas con la entrada de Dirección). Sin rastro no hay datos: si falla, el error sube y la herramienta falla.
export async function auditReport(
  deps: ReportToolDeps,
  ctx: ToolAuthContext,
  operation: ReportOperation,
  args: InformeEntrada,
  model: ReportModel,
): Promise<void> {
  await auditReportAs(deps, await deps.currentActor(ctx), operation, args, model);
}

// Lo mismo cuando el actor ya se conoce (la descarga por enlace se completa en el navegador, sin contexto de herramienta).
export async function auditReportAs(
  deps: Pick<ReportToolDeps, "auditChanges" | "now">,
  actor: { readonly id: string },
  operation: ReportOperation,
  args: InformeEntrada,
  model: ReportModel,
): Promise<void> {
  const after: ChangeValues = {
    operacion: operation,
    mes: model.month,
    ambito: model.scope,
    detalle: model.detail,
    filtro_tecnico: args.tecnico ?? null,
    filtro_cliente: args.cliente_id ?? null,
    filtro_bloque: args.bloque_id ?? null,
    sesiones: model.totals.sessionCount,
    horas_imputadas: model.totals.totalImputedHours,
  };
  await deps.auditChanges.record({
    occurredAt: (deps.now ?? (() => new Date()))(),
    actor: actor.id,
    action: "consultar_detalle",
    resourceType: "consulta",
    resource: `informe:${model.month}`,
    before: null,
    after,
    reason: `Informe mensual: ${operation}`,
    correlation: null,
  });
}
