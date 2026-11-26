// Cierre y reapertura de mes (Parte 10, T5; D11): «una vez cerrado, nadie puede modificar tareas ni horas de
// ese periodo. Para corregir, Administración reabre el mes (sin tocar datos), el técnico corrige lo suyo y
// Administración lo vuelve a cerrar; todo queda auditado.» La autorización es la función inyectada: este
// servicio no comprueba roles por su cuenta (CLAUDE.md).
import type { ChangeEvent } from "./audit-changes.ts";
import type { Authorize, Role } from "./authorization.ts";
import { DomainError } from "./errors.ts";
import {
  isMonthKey,
  madridMonthBounds,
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

// Resultado del cierre: cuántas sesiones abiertas se cerraron con él (sin nombres ni ids de técnico).
export interface CloseMonthResult {
  readonly closedSessions: number;
}

export interface PeriodService {
  // Cierra el mes y las sesiones abiertas que empezaron en él (Parte 12, B2).
  closeMonth(actor: PeriodActor, month: string): Promise<CloseMonthResult>;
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
  async function prepare(
    actor: PeriodActor,
    month: string,
    action: PeriodAction,
    target: PeriodState,
  ): Promise<PeriodState> {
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
    return before;
  }

  const periodEvent = (
    actor: PeriodActor,
    month: string,
    action: PeriodAction,
    before: PeriodState,
    target: PeriodState,
    at: Date,
  ): ChangeEvent => ({
    occurredAt: at,
    actor: actor.id,
    action,
    resourceType: "periodo",
    resource: month,
    before: { state: before },
    after: { state: target },
    reason: null,
    correlation: null,
  });

  async function change(
    actor: PeriodActor,
    month: string,
    action: PeriodAction,
    target: PeriodState,
  ): Promise<void> {
    const before = await prepare(actor, month, action, target);
    const changedAt = now();
    await repository.setStateAudited(
      { month, state: target, changedBy: actor.id, changedAt },
      periodEvent(actor, month, action, before, target, changedAt),
    );
  }

  return {
    async closeMonth(actor, month) {
      const before = await prepare(actor, month, "cerrar_mes", "cerrado");
      const closedAt = now();
      const { from, before: nextMonth } = madridMonthBounds(month);
      // Nunca se computan horas fuera del mes cerrado: el fin es el menor del cierre y el mes siguiente.
      const endedAt = new Date(Math.min(closedAt.getTime(), nextMonth.getTime()));
      const closedSessions = await repository.closeMonthAudited(
        { month, state: "cerrado", changedBy: actor.id, changedAt: closedAt },
        periodEvent(actor, month, "cerrar_mes", before, "cerrado", closedAt),
        {
          startsFrom: from,
          startsBefore: nextMonth,
          endedAt,
          eventFor: (sessionId) => ({
            occurredAt: closedAt,
            actor: actor.id,
            action: "corregir",
            resourceType: "sesion",
            resource: sessionId,
            before: { endedAt: null },
            after: { endedAt: endedAt.toISOString(), cierreDeMes: month },
            reason: null,
            correlation: null,
          }),
        },
      );
      return { closedSessions };
    },
    reopenMonth: (actor, month) => change(actor, month, "reabrir_mes", "abierto"),
    async isOpenFor(date) {
      return (await repository.getState(monthOf(date))) === "abierto";
    },
  };
}
