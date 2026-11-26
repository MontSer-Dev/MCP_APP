// Cierre y reapertura de mes (Parte 10, T5; D11): «una vez cerrado, nadie puede modificar tareas ni horas de
// ese periodo. Para corregir, Administración reabre el mes (sin tocar datos), el técnico corrige lo suyo y
// Administración lo vuelve a cerrar; todo queda auditado.» La autorización es la función inyectada: este
// servicio no comprueba roles por su cuenta (CLAUDE.md).
import type { AuditChangeLog } from "./audit-changes.ts";
import type { Authorize, Role } from "./authorization.ts";
import { DomainError } from "./errors.ts";
import {
  isMonthKey,
  monthOf,
  type PeriodRepository,
  type PeriodState,
  PeriodStateError,
} from "./period.ts";

// Quien actúa: identificador interno (del contexto autenticado) y rol.
export interface PeriodActor {
  readonly id: string;
  readonly role: Role;
}

export interface PeriodService {
  closeMonth(actor: PeriodActor, month: string): Promise<void>;
  reopenMonth(actor: PeriodActor, month: string): Promise<void>;
  // Dice si se pueden modificar tareas y horas de la fecha: es el valor de `monthOpen` para `authorize`.
  isOpenFor(date: Date): Promise<boolean>;
}

export interface PeriodServiceDeps {
  readonly authorizer: Authorize;
  readonly repository: PeriodRepository;
  readonly auditLog: AuditChangeLog;
  readonly now?: () => Date;
}

type PeriodAction = "cerrar_mes" | "reabrir_mes";

export function createPeriodService(deps: PeriodServiceDeps): PeriodService {
  const { authorizer, repository, auditLog } = deps;
  const now = deps.now ?? (() => new Date());

  // Decisión de orden: primero se guarda el cambio y después se audita. Si la auditoría falla, se intenta
  // devolver el mes a su estado anterior y el error de la auditoría se propaga siempre (no se traga). Así
  // no queda un cambio de estado sin rastro; si además falla la restauración, el fallo sigue siendo visible
  // (se lanza el error de la auditoría) y el estado real lo dice el repositorio.
  async function change(
    actor: PeriodActor,
    month: string,
    action: PeriodAction,
    target: PeriodState,
  ): Promise<void> {
    if (!authorizer({ role: actor.role, action, relation: "propio" }).allowed) {
      throw new DomainError("no_autorizado", "Acción no permitida.");
    }
    if (!isMonthKey(month)) {
      throw new DomainError(
        "entrada_invalida",
        "El mes debe ser el primer día de un mes (AAAA-MM-01).",
      );
    }
    const before = await repository.getState(month);
    if (before === target) {
      throw new PeriodStateError(`El mes ya está ${target}.`);
    }
    const changedAt = now();
    await repository.setState({ month, state: target, changedBy: actor.id, changedAt });
    try {
      await auditLog.record({
        occurredAt: changedAt,
        actor: actor.id,
        action,
        resourceType: "periodo",
        resource: month,
        before: { state: before },
        after: { state: target },
        reason: null,
        correlation: null,
      });
    } catch (error) {
      await restore(actor, month, before, changedAt);
      throw error;
    }
  }

  async function restore(
    actor: PeriodActor,
    month: string,
    state: PeriodState,
    at: Date,
  ): Promise<void> {
    try {
      await repository.setState({ month, state, changedBy: actor.id, changedAt: at });
    } catch {
      // Se conserva el error original de la auditoría; la restauración fallida no lo sustituye.
    }
  }

  return {
    closeMonth: (actor, month) => change(actor, month, "cerrar_mes", "cerrado"),
    reopenMonth: (actor, month) => change(actor, month, "reabrir_mes", "abierto"),
    async isOpenFor(date) {
      return (await repository.getState(monthOf(date))) === "abierto";
    },
  };
}
