// Puertos de los catálogos (Parte 11, T3). Dominio puro: aquí solo se dice qué pide el dominio; los adaptadores
// (en memoria y PostgreSQL) viven en src/persistence/.
//
// REGLA DE ATOMICIDAD (S9 de la Parte 10, L18; S4 de la Parte 11): cada escritura recibe el `ChangeEvent` y
// guarda el cambio y su auditoría en UNA sola operación del repositorio. Si falla cualquiera de los dos, no
// queda aplicado ninguno y el error se propaga. Un resultado que no aplica nada (`duplicado`,
// `no_encontrado`) tampoco deja entrada de auditoría. En PostgreSQL: `inTransaction` con el INSERT/UPDATE/
// DELETE y el INSERT en app.audit_changes dentro de la misma transacción.
//
// UNICIDAD: el repositorio rechaza (`duplicado`) lo que repite la clave exacta de `exactKey` (nombre exacto
// del cliente, del proyecto, del subcliente dentro de su cliente, del bloque dentro de su departamento) y el
// número de presupuesto por su forma normalizada. Lo «parecido» (misma forma normalizada, otro texto) NO lo
// rechaza el repositorio: lo detecta el servicio con `findSimilar` y lo decide quien confirma.
import {
  type Block,
  type Budget,
  type CatalogEntityMap,
  type CatalogKind,
  type Client,
  type Project,
  type Subclient,
} from "./entities.ts";
import { type ChangeEvent } from "../audit-changes.ts";

export type { Block, Budget, Client, Project, Subclient };

export type InsertResult = "ok" | "duplicado";
export type UpdateResult = "ok" | "duplicado" | "no_encontrado";
export type DeleteResult = "ok" | "no_encontrado";

export interface ListOptions {
  readonly includeInactive: boolean;
  // Solo tiene efecto en subclientes y proyectos: los de ese cliente.
  readonly clientId?: string;
}

export interface BudgetFilter {
  readonly includeInactive: boolean;
  readonly clientId?: string;
  readonly projectId?: string;
}

export interface CatalogRepository {
  find<K extends CatalogKind>(kind: K, id: string): Promise<CatalogEntityMap[K] | null>;
  // Orden estable: por forma normalizada del nombre (y departamento en bloques) y, a igualdad, por id.
  list<K extends CatalogKind>(kind: K, options: ListOptions): Promise<CatalogEntityMap[K][]>;
  // `fragment` llega YA normalizado (`normalizeName`); se busca como parte de `normalizedName`, tratando
  // `%` y `_` como texto literal. Como mucho `limit` clientes, ordenados por `normalizedName` y id.
  searchClients(
    fragment: string,
    options: { readonly includeInactive: boolean; readonly limit: number },
  ): Promise<Client[]>;
  // Entidades del mismo ámbito con la misma forma normalizada que `candidate`, activas o no, sin contar al
  // propio candidato (mismo id).
  findSimilar<K extends CatalogKind>(
    kind: K,
    candidate: CatalogEntityMap[K],
  ): Promise<CatalogEntityMap[K][]>;
  insertAudited<K extends CatalogKind>(
    kind: K,
    entity: CatalogEntityMap[K],
    event: ChangeEvent,
  ): Promise<InsertResult>;
  // Sustituye la fila con ese `id` (el contenido ya viene validado y con la forma normalizada recalculada).
  updateAudited<K extends CatalogKind>(
    kind: K,
    entity: CatalogEntityMap[K],
    event: ChangeEvent,
  ): Promise<UpdateResult>;

  findBudget(id: string): Promise<Budget | null>;
  // Orden estable: por forma normalizada del número y, a igualdad, por id.
  listBudgets(filter: BudgetFilter): Promise<Budget[]>;
  // Número único por su forma normalizada.
  insertBudgetAudited(budget: Budget, event: ChangeEvent): Promise<InsertResult>;
  updateBudgetAudited(budget: Budget, event: ChangeEvent): Promise<UpdateResult>;
  // Los presupuestos sí se borran (D10), pero nunca los que tienen horas: eso lo comprueba el servicio con
  // `HoursUsage` antes de llamar aquí.
  deleteBudgetAudited(id: string, event: ChangeEvent): Promise<DeleteResult>;
}

// Puerto de uso de horas (S3.9, D12): dice si algo tiene horas registradas. Hoy NO tiene implementación real:
// las horas llegan en la Parte 12 (las pruebas lo simulan). Se pregunta antes de borrar un presupuesto.
export type HoursOwnerKind = CatalogKind | "presupuesto";

export interface HoursUsage {
  hasHours(kind: HoursOwnerKind, id: string): Promise<boolean>;
}
