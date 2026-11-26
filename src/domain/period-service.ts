// Cierre y reapertura de mes (Parte 10, T5; D11): «una vez cerrado, nadie puede modificar tareas ni horas de
// ese periodo. Para corregir, Administración reabre el mes (sin tocar datos), el técnico corrige lo suyo y
// Administración lo vuelve a cerrar; todo queda auditado.» La autorización es la función inyectada: este
// servicio no comprueba roles por su cuenta (CLAUDE.md).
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
  readonly now?: () => Date;
}

type PeriodAction = "cerrar_mes" | "reabrir_mes";

export function createPeriodService(deps: PeriodServiceDeps): PeriodService {
  const { authorizer, repository } = deps;
  const now = deps.now ?? (() => new Date());

  // S9 (L18): el cambio de estado y su registro de auditoría son UNA sola operación del repositorio. Si falla
  // cualquiera de los dos no se aplica ninguno y el error se propaga: no hay «restaurar».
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
    await repository.setStateAudited(
      { month, state: target, changedBy: actor.id, changedAt },
      {
        occurredAt: changedAt,
        actor: actor.id,
        action,
        resourceType: "periodo",
        resource: month,
        before: { state: before },
        after: { state: target },
        reason: null,
        correlation: null,
      },
    );
  }

  return {
    closeMonth: (actor, month) => change(actor, month, "cerrar_mes", "cerrado"),
    reopenMonth: (actor, month) => change(actor, month, "reabrir_mes", "abierto"),
    async isOpenFor(date) {
      return (await repository.getState(monthOf(date))) === "abierto";
    },
  };
}
