// Servicio de presupuestos (Parte 11, T3; S3.3, S3.5, S3.9, S8a). Dominio puro, con la función de
// autorización inyectada.
//
// API PÚBLICA (la usan las herramientas MCP `listar_presupuestos` y `gestionar_presupuestos`):
//   createBudgetService({ authorize, repository, hoursUsage, now?, newId? }) -> BudgetService
//   listBudgets(actor, { clientId?, projectId?, includeInactive? }) -> BudgetSummary[]
//       Lista básica (id, número, cliente, proyecto, estado, activo) para TODOS los roles conocidos
//       (`presupuesto_ver`); pedir inactivos exige `presupuesto_gestionar`.
//   createBudget(actor, { number, clientId, projectId? })       -> Budget   (solo Administración)
//   editBudget(actor, id, { number?, clientId?, projectId?, status? }) -> Budget (solo Administración)
//   deactivateBudget / reactivateBudget (actor, id)             -> Budget   (solo Administración)
//   checkDeleteBudget(actor, id)                                -> void     (misma política que borrar, sin borrar)
//   deleteBudget(actor, id)                                     -> void     (solo Administración, D10)
// Errores: DomainError con `entrada_invalida`, `no_encontrada` y `no_autorizado`.
//
// Un presupuesto con horas NUNCA se borra: `deleteBudget` pregunta al puerto `HoursUsage` y, si tiene horas,
// responde `entrada_invalida` con un mensaje que indica desactivarlo (no hay código propio: añadir uno exige
// reflejarlo en src/mcp/). Comprobar y borrar no son atómicos: si unas horas llegan entre
// las dos cosas, la integridad la debe garantizar la clave ajena de las horas (Parte 12).
import { randomUUID } from "node:crypto";
import { type Authorize } from "../authorization.ts";
import { type CatalogRepository, type HoursUsage } from "./catalog-repository.ts";
import {
  type Budget,
  type BudgetChanges,
  type OpenState,
  editedBudget,
  newBudget,
} from "./entities.ts";
import { assertProjectMatchesBudgetClient } from "./rules.ts";
import {
  type CatalogActor,
  assertAllowed,
  auditEvent,
  budgetValues,
  changedValues,
  invalid,
  notFound,
  requireActiveClient,
} from "./support.ts";

export interface BudgetServiceDeps {
  readonly authorize: Authorize;
  readonly repository: CatalogRepository;
  readonly hoursUsage: HoursUsage;
  readonly now?: () => Date;
  readonly newId?: () => string;
}

// Lo único que se enseña de un presupuesto en la lista: no lleva fechas ni datos internos.
export interface BudgetSummary {
  readonly id: string;
  readonly number: string;
  readonly clientId: string;
  readonly projectId: string | null;
  readonly status: OpenState;
  readonly active: boolean;
}

export interface BudgetListFilter {
  readonly clientId?: string;
  readonly projectId?: string;
  readonly includeInactive?: boolean;
}

const summaryOf = (b: Budget): BudgetSummary => ({
  id: b.id,
  number: b.number,
  clientId: b.clientId,
  projectId: b.projectId,
  status: b.status,
  active: b.active,
});

export function createBudgetService(deps: BudgetServiceDeps) {
  const { authorize, repository, hoursUsage } = deps;
  const now = deps.now ?? (() => new Date());
  const newId = deps.newId ?? randomUUID;

  const allowManage = (actor: CatalogActor): void => {
    assertAllowed(authorize, actor, "presupuesto_gestionar");
  };

  // Un presupuesto vinculado a un proyecto: ambos del mismo cliente (S3.3).
  async function assertLinkable(clientId: string, projectId: string | null): Promise<void> {
    if (projectId === null) return;
    assertProjectMatchesBudgetClient(clientId, await repository.find("proyecto", projectId));
  }

  async function setActive(actor: CatalogActor, id: string, active: boolean): Promise<Budget> {
    allowManage(actor);
    const current = await repository.findBudget(id);
    if (current === null) throw notFound("El presupuesto no existe.");
    if (current.active === active) return current;
    const next: Budget = { ...current, active, updatedAt: now() };
    const event = auditEvent(
      actor,
      next.updatedAt,
      active ? "reactivar" : "desactivar",
      "presupuesto",
      id,
      { active: current.active },
      { active },
    );
    const result = await repository.updateBudgetAudited(next, event);
    if (result === "no_encontrado") throw notFound("El presupuesto no existe.");
    if (result === "duplicado") throw invalid("Ya existe un presupuesto con ese número.");
    return next;
  }

  // Política del borrado, común a la comprobación previa y al borrado: autorización, existencia y sin horas.
  async function loadDeletable(actor: CatalogActor, id: string): Promise<Budget> {
    allowManage(actor);
    const current = await repository.findBudget(id);
    if (current === null) throw notFound("El presupuesto no existe.");
    if (await hoursUsage.hasHours("presupuesto", id)) {
      throw invalid("El presupuesto tiene horas registradas: desactívalo en lugar de borrarlo.");
    }
    return current;
  }

  return {
    async listBudgets(actor: CatalogActor, filter: BudgetListFilter): Promise<BudgetSummary[]> {
      assertAllowed(authorize, actor, "presupuesto_ver");
      const includeInactive = filter.includeInactive === true;
      if (includeInactive) allowManage(actor);
      const budgets = await repository.listBudgets({
        includeInactive,
        ...(filter.clientId === undefined ? {} : { clientId: filter.clientId }),
        ...(filter.projectId === undefined ? {} : { projectId: filter.projectId }),
      });
      return budgets.map(summaryOf);
    },

    async createBudget(
      actor: CatalogActor,
      input: { readonly number: string; readonly clientId: string; readonly projectId?: string },
    ): Promise<Budget> {
      allowManage(actor);
      const budget = newBudget(
        newId(),
        input.number,
        input.clientId,
        input.projectId ?? null,
        now(),
      );
      await requireActiveClient(repository, budget.clientId);
      await assertLinkable(budget.clientId, budget.projectId);
      const event = auditEvent(
        actor,
        budget.createdAt,
        "crear",
        "presupuesto",
        budget.id,
        null,
        budgetValues(budget),
      );
      if ((await repository.insertBudgetAudited(budget, event)) === "duplicado") {
        throw invalid("Ya existe un presupuesto con ese número.");
      }
      return budget;
    },

    async editBudget(actor: CatalogActor, id: string, changes: BudgetChanges): Promise<Budget> {
      allowManage(actor);
      const current = await repository.findBudget(id);
      if (current === null) throw notFound("El presupuesto no existe.");
      const next = editedBudget(current, changes, now());
      const change = changedValues(budgetValues(current), budgetValues(next));
      // Sin cambios reales no se guarda ni se audita.
      if (change === null) return current;
      if (next.clientId !== current.clientId) await requireActiveClient(repository, next.clientId);
      if (next.clientId !== current.clientId || next.projectId !== current.projectId) {
        await assertLinkable(next.clientId, next.projectId);
      }
      const event = auditEvent(
        actor,
        next.updatedAt,
        "editar",
        "presupuesto",
        id,
        change.before,
        change.after,
      );
      const result = await repository.updateBudgetAudited(next, event);
      if (result === "no_encontrado") throw notFound("El presupuesto no existe.");
      if (result === "duplicado") throw invalid("Ya existe un presupuesto con ese número.");
      return next;
    },

    deactivateBudget(actor: CatalogActor, id: string): Promise<Budget> {
      return setActive(actor, id, false);
    },

    reactivateBudget(actor: CatalogActor, id: string): Promise<Budget> {
      return setActive(actor, id, true);
    },

    // Comprobación previa del borrado, sin borrar ni auditar nada: la usa la capa MCP antes de emitir el permiso
    // de un solo uso, para que solo reciba permiso quien puede borrar un presupuesto que se puede borrar.
    async checkDeleteBudget(actor: CatalogActor, id: string): Promise<void> {
      await loadDeletable(actor, id);
    },

    // D10 y D12: se puede borrar un presupuesto, nunca uno con horas.
    async deleteBudget(actor: CatalogActor, id: string): Promise<void> {
      const current = await loadDeletable(actor, id);
      const event = auditEvent(
        actor,
        now(),
        "borrar",
        "presupuesto",
        id,
        budgetValues(current),
        null,
      );
      if ((await repository.deleteBudgetAudited(id, event)) === "no_encontrado") {
        throw notFound("El presupuesto no existe.");
      }
    },
  };
}

export type BudgetService = ReturnType<typeof createBudgetService>;
