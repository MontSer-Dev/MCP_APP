// Detalle por técnico para Dirección (Parte 10, S4, D2): «Dirección sin motivo recibe resúmenes; con motivo
// recibe el detalle con alias, y la consulta queda auditada con el motivo.» La decisión la toma siempre el
// autorizador inyectado; aquí solo se deja el rastro. Si el rastro no se puede guardar, la consulta falla.
import type { AuditChangeLog } from "./audit-changes.ts";
import type { AccessDecision, Authorize, Role } from "./authorization.ts";
import { DomainError } from "./errors.ts";

export const MAX_REASON_LENGTH = 500;

export interface DetailActor {
  readonly id: string;
  readonly role: Role;
}

export interface DetailAccessDeps {
  readonly authorizer: Authorize;
  readonly auditLog: AuditChangeLog;
  readonly now?: () => Date;
}

export interface DetailAccess {
  requestDetail(
    actor: DetailActor,
    reason: string | undefined,
    options?: { readonly correlation?: string },
  ): Promise<{ readonly allowed: true; readonly scope: "detalle_con_motivo" }>;
  summaryScope(actor: DetailActor): AccessDecision;
}

export function createDetailAccess(deps: DetailAccessDeps): DetailAccess {
  const now = deps.now ?? (() => new Date());

  return {
    async requestDetail(actor, reason, options) {
      const trimmed = reason?.trim();
      const decision = deps.authorizer({
        role: actor.role,
        action: "ver_detalle",
        relation: "ajeno",
        ...(trimmed === undefined ? {} : { reason: trimmed }),
      });
      if (!decision.allowed || decision.scope !== "detalle_con_motivo" || !trimmed) {
        throw new DomainError("no_autorizado", "No autorizado.");
      }
      if (trimmed.length > MAX_REASON_LENGTH) {
        throw new DomainError(
          "entrada_invalida",
          `El motivo no puede superar los ${String(MAX_REASON_LENGTH)} caracteres.`,
        );
      }
      // Sin rastro no hay detalle: un fallo de la auditoría se propaga y la consulta falla.
      await deps.auditLog.record({
        occurredAt: now(),
        actor: actor.id,
        action: "consultar_detalle",
        resourceType: "consulta",
        resource: null,
        before: null,
        after: null,
        reason: trimmed,
        correlation: options?.correlation ?? null,
      });
      return { allowed: true, scope: "detalle_con_motivo" };
    },

    // Qué recibe el actor sin indicar motivo; la decisión es siempre del autorizador.
    summaryScope(actor) {
      return deps.authorizer({ role: actor.role, action: "ver", relation: "ajeno" });
    },
  };
}
