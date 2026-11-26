// Repositorio de catálogos en memoria, para pruebas rápidas y para el servidor hasta que se conecte PostgreSQL
// (Parte 11, T3). Implementa el mismo puerto que el de PostgreSQL y debe pasar el mismo contrato
// (test/persistence/catalog-repository-contract.ts).
//
// Cada escritura es una sola operación con su auditoría (S9): primero se comprueba la unicidad, después se
// aplica el cambio y se registra el evento; si el registro falla, se deshace el cambio y el error se
// propaga (la «transacción» en memoria). Solo se deshace si el valor sigue siendo el que esta operación
// guardó, para no pisar un cambio posterior.
import { type AuditChangeLog, type ChangeEvent } from "../domain/audit-changes.ts";
import {
  type BudgetFilter,
  type CatalogRepository,
  type DeleteResult,
  type InsertResult,
  type ListOptions,
  type UpdateResult,
} from "../domain/catalog/catalog-repository.ts";
import {
  type Budget,
  type CatalogEntityMap,
  type CatalogKind,
  type Client,
} from "../domain/catalog/entities.ts";
import { exactKey, normalizedKey } from "../domain/catalog/keys.ts";
import { InMemoryAuditChanges } from "./in-memory-audit-changes.ts";

type Stores = { readonly [K in CatalogKind]: Map<string, CatalogEntityMap[K]> };

const byKeyThenId = (a: { key: string; id: string }, b: { key: string; id: string }): number =>
  a.key < b.key ? -1 : a.key > b.key ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

export class InMemoryCatalogRepository implements CatalogRepository {
  readonly #stores: Stores = {
    cliente: new Map(),
    subcliente: new Map(),
    proyecto: new Map(),
    bloque: new Map(),
  };
  readonly #budgets = new Map<string, Budget>();
  readonly #audit: AuditChangeLog;

  // `audit` es donde cada escritura deja su registro. Sin él, uno propio que nadie más lee: para que el
  // servidor lo vea, se pasa el mismo registro que usa el resto (create-persistence.ts).
  constructor(audit: AuditChangeLog = new InMemoryAuditChanges()) {
    this.#audit = audit;
  }

  #store<K extends CatalogKind>(kind: K): Map<string, CatalogEntityMap[K]> {
    return this.#stores[kind];
  }

  find<K extends CatalogKind>(kind: K, id: string): Promise<CatalogEntityMap[K] | null> {
    return Promise.resolve(this.#store(kind).get(id) ?? null);
  }

  list<K extends CatalogKind>(kind: K, options: ListOptions): Promise<CatalogEntityMap[K][]> {
    const sorted = [...this.#store(kind).values()]
      .filter((entity) => options.includeInactive || entity.active)
      .filter(
        (entity) =>
          options.clientId === undefined ||
          !("clientId" in entity) ||
          entity.clientId === options.clientId,
      )
      .map((entity) => ({ entity, key: normalizedKey(kind, entity), id: entity.id }))
      .sort(byKeyThenId);
    return Promise.resolve(sorted.map((item) => item.entity));
  }

  searchClients(
    fragment: string,
    options: { readonly includeInactive: boolean; readonly limit: number },
  ): Promise<Client[]> {
    const found = [...this.#stores.cliente.values()]
      .filter((client) => options.includeInactive || client.active)
      .filter((client) => client.normalizedName.includes(fragment))
      .map((client) => ({ client, key: client.normalizedName, id: client.id }))
      .sort(byKeyThenId)
      .slice(0, options.limit);
    return Promise.resolve(found.map((item) => item.client));
  }

  findSimilar<K extends CatalogKind>(
    kind: K,
    candidate: CatalogEntityMap[K],
  ): Promise<CatalogEntityMap[K][]> {
    const key = normalizedKey(kind, candidate);
    const similar = [...this.#store(kind).values()]
      .filter((entity) => entity.id !== candidate.id && normalizedKey(kind, entity) === key)
      .map((entity) => ({ entity, key, id: entity.id }))
      .sort(byKeyThenId);
    return Promise.resolve(similar.map((item) => item.entity));
  }

  async insertAudited<K extends CatalogKind>(
    kind: K,
    entity: CatalogEntityMap[K],
    event: ChangeEvent,
  ): Promise<InsertResult> {
    const store = this.#store(kind);
    const key = exactKey(kind, entity);
    for (const stored of store.values()) {
      if (exactKey(kind, stored) === key) return "duplicado";
    }
    store.set(entity.id, entity);
    try {
      await this.#audit.record(event);
    } catch (error) {
      if (store.get(entity.id) === entity) store.delete(entity.id);
      throw error;
    }
    return "ok";
  }

  async updateAudited<K extends CatalogKind>(
    kind: K,
    entity: CatalogEntityMap[K],
    event: ChangeEvent,
  ): Promise<UpdateResult> {
    const store = this.#store(kind);
    const previous = store.get(entity.id);
    if (previous === undefined) return "no_encontrado";
    const key = exactKey(kind, entity);
    for (const stored of store.values()) {
      if (stored.id !== entity.id && exactKey(kind, stored) === key) return "duplicado";
    }
    store.set(entity.id, entity);
    try {
      await this.#audit.record(event);
    } catch (error) {
      if (store.get(entity.id) === entity) store.set(entity.id, previous);
      throw error;
    }
    return "ok";
  }

  findBudget(id: string): Promise<Budget | null> {
    return Promise.resolve(this.#budgets.get(id) ?? null);
  }

  listBudgets(filter: BudgetFilter): Promise<Budget[]> {
    const sorted = [...this.#budgets.values()]
      .filter(
        (budget) =>
          (filter.includeInactive || budget.active) &&
          (filter.clientId === undefined || budget.clientId === filter.clientId) &&
          (filter.projectId === undefined || budget.projectId === filter.projectId),
      )
      .map((budget) => ({ budget, key: budget.normalizedNumber, id: budget.id }))
      .sort(byKeyThenId);
    return Promise.resolve(sorted.map((item) => item.budget));
  }

  async insertBudgetAudited(budget: Budget, event: ChangeEvent): Promise<InsertResult> {
    for (const stored of this.#budgets.values()) {
      if (stored.normalizedNumber === budget.normalizedNumber) return "duplicado";
    }
    this.#budgets.set(budget.id, budget);
    try {
      await this.#audit.record(event);
    } catch (error) {
      if (this.#budgets.get(budget.id) === budget) this.#budgets.delete(budget.id);
      throw error;
    }
    return "ok";
  }

  async updateBudgetAudited(budget: Budget, event: ChangeEvent): Promise<UpdateResult> {
    const previous = this.#budgets.get(budget.id);
    if (previous === undefined) return "no_encontrado";
    for (const stored of this.#budgets.values()) {
      if (stored.id !== budget.id && stored.normalizedNumber === budget.normalizedNumber) {
        return "duplicado";
      }
    }
    this.#budgets.set(budget.id, budget);
    try {
      await this.#audit.record(event);
    } catch (error) {
      if (this.#budgets.get(budget.id) === budget) this.#budgets.set(budget.id, previous);
      throw error;
    }
    return "ok";
  }

  async deleteBudgetAudited(id: string, event: ChangeEvent): Promise<DeleteResult> {
    const previous = this.#budgets.get(id);
    if (previous === undefined) return "no_encontrado";
    this.#budgets.delete(id);
    try {
      await this.#audit.record(event);
    } catch (error) {
      if (!this.#budgets.has(id)) this.#budgets.set(id, previous);
      throw error;
    }
    return "ok";
  }
}
