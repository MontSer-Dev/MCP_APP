// Repositorio PostgreSQL de los catálogos y los presupuestos (Parte 11, T6). ESQUELETO: fija el nombre y las
// firmas para que `create-persistence.ts` y las herramientas MCP compilen mientras se escribe el adaptador real
// (migración 009, tablas app.clients, subclients, projects, blocks y budgets). Cada método falla con un error claro
// hasta que T6 lo implemente; el escritor de T6 sustituye este fichero entero.
import type pg from "pg";
import {
  type CatalogRepository,
  type DeleteResult,
  type InsertResult,
  type UpdateResult,
} from "../domain/catalog/catalog-repository.ts";
import {
  type Budget,
  type CatalogEntityMap,
  type CatalogKind,
  type Client,
} from "../domain/catalog/entities.ts";

const pending = (): Promise<never> =>
  Promise.reject(new Error("PostgresCatalogRepository: pendiente de implementar (T6)."));

export class PostgresCatalogRepository implements CatalogRepository {
  // Protegido, y no `#privado`, para no tener que leerlo en este esqueleto (el adaptador real lo usará).
  protected readonly pool: Pick<pg.Pool, "query" | "connect">;

  constructor(pool: Pick<pg.Pool, "query" | "connect">) {
    this.pool = pool;
  }

  find<K extends CatalogKind>(): Promise<CatalogEntityMap[K] | null> {
    return pending();
  }
  list<K extends CatalogKind>(): Promise<CatalogEntityMap[K][]> {
    return pending();
  }
  searchClients(): Promise<Client[]> {
    return pending();
  }
  findSimilar<K extends CatalogKind>(): Promise<CatalogEntityMap[K][]> {
    return pending();
  }
  insertAudited(): Promise<InsertResult> {
    return pending();
  }
  updateAudited(): Promise<UpdateResult> {
    return pending();
  }
  findBudget(): Promise<Budget | null> {
    return pending();
  }
  listBudgets(): Promise<Budget[]> {
    return pending();
  }
  insertBudgetAudited(): Promise<InsertResult> {
    return pending();
  }
  updateBudgetAudited(): Promise<UpdateResult> {
    return pending();
  }
  deleteBudgetAudited(): Promise<DeleteResult> {
    return pending();
  }
}
