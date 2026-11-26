// Repositorio PostgreSQL de los catálogos y los presupuestos (Parte 11, T6; migración 009). Implementa el mismo
// puerto que el repositorio en memoria y pasa el mismo contrato.
// Reglas: consultas siempre parametrizadas ($1, $2…) y como texto fijo, sin interpolar nada (AM-04); la
// aplicación solo tiene INSERT, SELECT y UPDATE, así que «borrar» un presupuesto es un borrado lógico
// (`deleted_at`); cada escritura guarda el cambio y su auditoría en UNA transacción (S9, L18 de la Parte 10).
// Orden estable con COLLATE "C": no depende de la configuración regional de la base y coincide con el orden de
// texto del repositorio en memoria.
import type pg from "pg";
import { type ChangeEvent } from "../domain/audit-changes.ts";
import {
  type BudgetFilter,
  type CatalogRepository,
  type DeleteResult,
  type InsertResult,
  type ListOptions,
  type UpdateResult,
} from "../domain/catalog/catalog-repository.ts";
import {
  type Block,
  type Budget,
  type CatalogEntityMap,
  type CatalogKind,
  type Client,
  type OpenState,
  type Project,
  type Subclient,
} from "../domain/catalog/entities.ts";
import { inTransaction, insertAuditChange } from "./postgres-audit-changes.ts";

type Db = Pick<pg.Pool, "query">;

// ---- Filas y su traducción a entidades ----

interface ClientRow {
  id: string;
  name: string;
  normalized_name: string;
  active: boolean;
  created_at: Date;
  updated_at: Date;
}
interface SubclientRow extends ClientRow {
  client_id: string;
}
interface ProjectRow extends ClientRow {
  client_id: string | null;
  status: OpenState;
}
interface BlockRow {
  id: string;
  department: string;
  normalized_department: string;
  name: string;
  normalized_name: string;
  active: boolean;
  created_at: Date;
  updated_at: Date;
}
interface BudgetRow {
  id: string;
  number: string;
  normalized_number: string;
  client_id: string;
  project_id: string | null;
  status: OpenState;
  active: boolean;
  created_at: Date;
  updated_at: Date;
}

const toClient = (r: ClientRow): Client => ({
  id: r.id,
  name: r.name,
  normalizedName: r.normalized_name,
  active: r.active,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});
const toSubclient = (r: SubclientRow): Subclient => ({
  id: r.id,
  clientId: r.client_id,
  name: r.name,
  normalizedName: r.normalized_name,
  active: r.active,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});
const toProject = (r: ProjectRow): Project => ({
  id: r.id,
  name: r.name,
  normalizedName: r.normalized_name,
  clientId: r.client_id,
  status: r.status,
  active: r.active,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});
const toBlock = (r: BlockRow): Block => ({
  id: r.id,
  department: r.department,
  normalizedDepartment: r.normalized_department,
  name: r.name,
  normalizedName: r.normalized_name,
  active: r.active,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});
const toBudget = (r: BudgetRow): Budget => ({
  id: r.id,
  number: r.number,
  normalizedNumber: r.normalized_number,
  clientId: r.client_id,
  projectId: r.project_id,
  status: r.status,
  active: r.active,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

// ---- Consultas (texto fijo, completo, sin interpolación) ----

// Clientes. Lectura: $1 = id. Listado: $1 = incluir inactivos. Parecidos: $1 = forma normalizada, $2 = id propio.
const CLIENT_FIND = `SELECT id, name, normalized_name, active, created_at, updated_at
  FROM app.clients WHERE id = $1`;
const CLIENT_LIST = `SELECT id, name, normalized_name, active, created_at, updated_at
  FROM app.clients WHERE ($1::boolean OR active)
  ORDER BY normalized_name COLLATE "C", id`;
const CLIENT_SIMILAR = `SELECT id, name, normalized_name, active, created_at, updated_at
  FROM app.clients WHERE normalized_name = $1 AND id <> $2
  ORDER BY id`;
// Búsqueda: $1 = fragmento normalizado (strpos: % y _ son texto), $2 = incluir inactivos, $3 = tope.
const CLIENT_SEARCH = `SELECT id, name, normalized_name, active, created_at, updated_at
  FROM app.clients WHERE strpos(normalized_name, $1) > 0 AND ($2::boolean OR active)
  ORDER BY normalized_name COLLATE "C", id
  LIMIT $3`;
const CLIENT_INSERT = `INSERT INTO app.clients (id, name, normalized_name, active, created_at, updated_at)
  VALUES ($1, $2, $3, $4, $5, $6)`;
const CLIENT_UPDATE = `UPDATE app.clients
  SET name = $2, normalized_name = $3, active = $4, updated_at = $5
  WHERE id = $1`;

// Subclientes. Listado: $1 = incluir inactivos, $2 = cliente (null = todos). Parecidos: $1 = cliente,
// $2 = forma normalizada, $3 = id propio.
const SUBCLIENT_FIND = `SELECT id, client_id, name, normalized_name, active, created_at, updated_at
  FROM app.subclients WHERE id = $1`;
const SUBCLIENT_LIST = `SELECT id, client_id, name, normalized_name, active, created_at, updated_at
  FROM app.subclients WHERE ($1::boolean OR active) AND ($2::uuid IS NULL OR client_id = $2::uuid)
  ORDER BY normalized_name COLLATE "C", id`;
const SUBCLIENT_SIMILAR = `SELECT id, client_id, name, normalized_name, active, created_at, updated_at
  FROM app.subclients WHERE client_id = $1 AND normalized_name = $2 AND id <> $3
  ORDER BY id`;
const SUBCLIENT_INSERT = `INSERT INTO app.subclients
  (id, client_id, name, normalized_name, active, created_at, updated_at)
  VALUES ($1, $2, $3, $4, $5, $6, $7)`;
// client_id va en el SET a propósito: si alguien intenta cambiarlo, salta el trigger de la migración 009.
const SUBCLIENT_UPDATE = `UPDATE app.subclients
  SET client_id = $2, name = $3, normalized_name = $4, active = $5, updated_at = $6
  WHERE id = $1`;

// Proyectos. Listado y parecidos como en subclientes, pero el parecido es global (sin cliente).
const PROJECT_FIND = `SELECT id, name, normalized_name, client_id, status, active, created_at, updated_at
  FROM app.projects WHERE id = $1`;
const PROJECT_LIST = `SELECT id, name, normalized_name, client_id, status, active, created_at, updated_at
  FROM app.projects WHERE ($1::boolean OR active) AND ($2::uuid IS NULL OR client_id = $2::uuid)
  ORDER BY normalized_name COLLATE "C", id`;
const PROJECT_SIMILAR = `SELECT id, name, normalized_name, client_id, status, active, created_at, updated_at
  FROM app.projects WHERE normalized_name = $1 AND id <> $2
  ORDER BY id`;
const PROJECT_INSERT = `INSERT INTO app.projects
  (id, name, normalized_name, client_id, status, active, created_at, updated_at)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`;
const PROJECT_UPDATE = `UPDATE app.projects
  SET name = $2, normalized_name = $3, client_id = $4, status = $5, active = $6, updated_at = $7
  WHERE id = $1`;

// Bloques. Listado: $1 = incluir inactivos. Parecidos: $1 = departamento normalizado, $2 = nombre normalizado,
// $3 = id propio.
const BLOCK_FIND = `SELECT id, department, normalized_department, name, normalized_name, active, created_at, updated_at
  FROM app.blocks WHERE id = $1`;
const BLOCK_LIST = `SELECT id, department, normalized_department, name, normalized_name, active, created_at, updated_at
  FROM app.blocks WHERE ($1::boolean OR active)
  ORDER BY normalized_name COLLATE "C", id`;
const BLOCK_SIMILAR = `SELECT id, department, normalized_department, name, normalized_name, active, created_at, updated_at
  FROM app.blocks WHERE normalized_department = $1 AND normalized_name = $2 AND id <> $3
  ORDER BY id`;
const BLOCK_INSERT = `INSERT INTO app.blocks
  (id, department, normalized_department, name, normalized_name, active, created_at, updated_at)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`;
const BLOCK_UPDATE = `UPDATE app.blocks
  SET department = $2, normalized_department = $3, name = $4, normalized_name = $5, active = $6, updated_at = $7
  WHERE id = $1`;

// Presupuestos: los borrados (deleted_at) no existen para nadie. Listado: $1 = incluir inactivos,
// $2 = cliente (null = todos), $3 = proyecto (null = todos).
const BUDGET_FIND = `SELECT id, number, normalized_number, client_id, project_id, status, active, created_at, updated_at
  FROM app.budgets WHERE id = $1 AND deleted_at IS NULL`;
const BUDGET_LIST = `SELECT id, number, normalized_number, client_id, project_id, status, active, created_at, updated_at
  FROM app.budgets
  WHERE deleted_at IS NULL AND ($1::boolean OR active)
    AND ($2::uuid IS NULL OR client_id = $2::uuid)
    AND ($3::uuid IS NULL OR project_id = $3::uuid)
  ORDER BY normalized_number COLLATE "C", id`;
const BUDGET_INSERT = `INSERT INTO app.budgets
  (id, number, normalized_number, client_id, project_id, status, active, created_at, updated_at)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`;
const BUDGET_UPDATE = `UPDATE app.budgets
  SET number = $2, normalized_number = $3, client_id = $4, project_id = $5, status = $6, active = $7, updated_at = $8
  WHERE id = $1 AND deleted_at IS NULL`;
// Borrado lógico: $1 = id, $2 = cuándo. Un presupuesto ya borrado no se vuelve a borrar.
const BUDGET_DELETE = `UPDATE app.budgets SET deleted_at = $2
  WHERE id = $1 AND deleted_at IS NULL`;

// ---- Una especificación por tipo de catálogo ----

interface KindSpec<E> {
  readonly find: (db: Db, id: string) => Promise<E | null>;
  readonly list: (db: Db, options: ListOptions) => Promise<E[]>;
  readonly similar: (db: Db, candidate: E) => Promise<E[]>;
  readonly insert: { readonly sql: string; readonly params: (entity: E) => unknown[] };
  readonly update: { readonly sql: string; readonly params: (entity: E) => unknown[] };
}

async function queryAll<R extends pg.QueryResultRow, E>(
  result: Promise<pg.QueryResult<R>>,
  map: (row: R) => E,
): Promise<E[]> {
  return (await result).rows.map(map);
}

async function queryOne<R extends pg.QueryResultRow, E>(
  result: Promise<pg.QueryResult<R>>,
  map: (row: R) => E,
): Promise<E | null> {
  const row = (await result).rows[0];
  return row === undefined ? null : map(row);
}

const SPECS: { readonly [K in CatalogKind]: KindSpec<CatalogEntityMap[K]> } = {
  cliente: {
    find: (db, id) => queryOne(db.query<ClientRow>(CLIENT_FIND, [id]), toClient),
    list: (db, o) => queryAll(db.query<ClientRow>(CLIENT_LIST, [o.includeInactive]), toClient),
    similar: (db, c) =>
      queryAll(db.query<ClientRow>(CLIENT_SIMILAR, [c.normalizedName, c.id]), toClient),
    insert: {
      sql: CLIENT_INSERT,
      params: (c) => [c.id, c.name, c.normalizedName, c.active, c.createdAt, c.updatedAt],
    },
    update: {
      sql: CLIENT_UPDATE,
      params: (c) => [c.id, c.name, c.normalizedName, c.active, c.updatedAt],
    },
  },
  subcliente: {
    find: (db, id) => queryOne(db.query<SubclientRow>(SUBCLIENT_FIND, [id]), toSubclient),
    list: (db, o) =>
      queryAll(
        db.query<SubclientRow>(SUBCLIENT_LIST, [o.includeInactive, o.clientId ?? null]),
        toSubclient,
      ),
    similar: (db, s) =>
      queryAll(
        db.query<SubclientRow>(SUBCLIENT_SIMILAR, [s.clientId, s.normalizedName, s.id]),
        toSubclient,
      ),
    insert: {
      sql: SUBCLIENT_INSERT,
      params: (s) => [
        s.id,
        s.clientId,
        s.name,
        s.normalizedName,
        s.active,
        s.createdAt,
        s.updatedAt,
      ],
    },
    update: {
      sql: SUBCLIENT_UPDATE,
      params: (s) => [s.id, s.clientId, s.name, s.normalizedName, s.active, s.updatedAt],
    },
  },
  proyecto: {
    find: (db, id) => queryOne(db.query<ProjectRow>(PROJECT_FIND, [id]), toProject),
    list: (db, o) =>
      queryAll(
        db.query<ProjectRow>(PROJECT_LIST, [o.includeInactive, o.clientId ?? null]),
        toProject,
      ),
    similar: (db, p) =>
      queryAll(db.query<ProjectRow>(PROJECT_SIMILAR, [p.normalizedName, p.id]), toProject),
    insert: {
      sql: PROJECT_INSERT,
      params: (p) => [
        p.id,
        p.name,
        p.normalizedName,
        p.clientId,
        p.status,
        p.active,
        p.createdAt,
        p.updatedAt,
      ],
    },
    update: {
      sql: PROJECT_UPDATE,
      params: (p) => [p.id, p.name, p.normalizedName, p.clientId, p.status, p.active, p.updatedAt],
    },
  },
  bloque: {
    find: (db, id) => queryOne(db.query<BlockRow>(BLOCK_FIND, [id]), toBlock),
    list: (db, o) => queryAll(db.query<BlockRow>(BLOCK_LIST, [o.includeInactive]), toBlock),
    similar: (db, b) =>
      queryAll(
        db.query<BlockRow>(BLOCK_SIMILAR, [b.normalizedDepartment, b.normalizedName, b.id]),
        toBlock,
      ),
    insert: {
      sql: BLOCK_INSERT,
      params: (b) => [
        b.id,
        b.department,
        b.normalizedDepartment,
        b.name,
        b.normalizedName,
        b.active,
        b.createdAt,
        b.updatedAt,
      ],
    },
    update: {
      sql: BLOCK_UPDATE,
      params: (b) => [
        b.id,
        b.department,
        b.normalizedDepartment,
        b.name,
        b.normalizedName,
        b.active,
        b.updatedAt,
      ],
    },
  },
};

// ---- Unicidad ----

// Restricciones de clave exacta (migración 009) y el índice único parcial del número de presupuesto. Solo
// estas se traducen a `duplicado`; cualquier otro error (clave ajena, CHECK, trigger, clave primaria) se
// propaga. Se mira el NOMBRE de la restricción, nunca el texto del mensaje.
const UNIQUE_CONSTRAINTS: ReadonlySet<string> = new Set([
  "clients_name_key",
  "subclients_client_name_key",
  "projects_name_key",
  "blocks_department_name_key",
  "budgets_normalized_number_key",
]);

function isDuplicate(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { code, constraint } = error as { code?: unknown; constraint?: unknown };
  return code === "23505" && typeof constraint === "string" && UNIQUE_CONSTRAINTS.has(constraint);
}

export class PostgresCatalogRepository implements CatalogRepository {
  readonly #pool: Pick<pg.Pool, "query" | "connect">;

  constructor(pool: Pick<pg.Pool, "query" | "connect">) {
    this.#pool = pool;
  }

  find<K extends CatalogKind>(kind: K, id: string): Promise<CatalogEntityMap[K] | null> {
    const spec: KindSpec<CatalogEntityMap[K]> = SPECS[kind];
    return spec.find(this.#pool, id);
  }

  list<K extends CatalogKind>(kind: K, options: ListOptions): Promise<CatalogEntityMap[K][]> {
    const spec: KindSpec<CatalogEntityMap[K]> = SPECS[kind];
    return spec.list(this.#pool, options);
  }

  searchClients(
    fragment: string,
    options: { readonly includeInactive: boolean; readonly limit: number },
  ): Promise<Client[]> {
    return queryAll(
      this.#pool.query<ClientRow>(CLIENT_SEARCH, [
        fragment,
        options.includeInactive,
        options.limit,
      ]),
      toClient,
    );
  }

  findSimilar<K extends CatalogKind>(
    kind: K,
    candidate: CatalogEntityMap[K],
  ): Promise<CatalogEntityMap[K][]> {
    const spec: KindSpec<CatalogEntityMap[K]> = SPECS[kind];
    return spec.similar(this.#pool, candidate);
  }

  insertAudited<K extends CatalogKind>(
    kind: K,
    entity: CatalogEntityMap[K],
    event: ChangeEvent,
  ): Promise<InsertResult> {
    const spec: KindSpec<CatalogEntityMap[K]> = SPECS[kind];
    return this.#insertAudited(spec.insert.sql, spec.insert.params(entity), event);
  }

  updateAudited<K extends CatalogKind>(
    kind: K,
    entity: CatalogEntityMap[K],
    event: ChangeEvent,
  ): Promise<UpdateResult> {
    const spec: KindSpec<CatalogEntityMap[K]> = SPECS[kind];
    return this.#changeAudited(spec.update.sql, spec.update.params(entity), event);
  }

  findBudget(id: string): Promise<Budget | null> {
    return queryOne(this.#pool.query<BudgetRow>(BUDGET_FIND, [id]), toBudget);
  }

  listBudgets(filter: BudgetFilter): Promise<Budget[]> {
    return queryAll(
      this.#pool.query<BudgetRow>(BUDGET_LIST, [
        filter.includeInactive,
        filter.clientId ?? null,
        filter.projectId ?? null,
      ]),
      toBudget,
    );
  }

  insertBudgetAudited(budget: Budget, event: ChangeEvent): Promise<InsertResult> {
    return this.#insertAudited(
      BUDGET_INSERT,
      [
        budget.id,
        budget.number,
        budget.normalizedNumber,
        budget.clientId,
        budget.projectId,
        budget.status,
        budget.active,
        budget.createdAt,
        budget.updatedAt,
      ],
      event,
    );
  }

  updateBudgetAudited(budget: Budget, event: ChangeEvent): Promise<UpdateResult> {
    return this.#changeAudited(
      BUDGET_UPDATE,
      [
        budget.id,
        budget.number,
        budget.normalizedNumber,
        budget.clientId,
        budget.projectId,
        budget.status,
        budget.active,
        budget.updatedAt,
      ],
      event,
    );
  }

  // Borrado lógico (la aplicación no tiene DELETE): marca `deleted_at` con el instante del evento, en la
  // misma transacción que la auditoría.
  async deleteBudgetAudited(id: string, event: ChangeEvent): Promise<DeleteResult> {
    const result = await this.#changeAudited(BUDGET_DELETE, [id, event.occurredAt], event);
    return result === "ok" ? "ok" : "no_encontrado";
  }

  // Alta: el INSERT y su auditoría en una transacción. Con la clave exacta repetida, ROLLBACK y `duplicado`
  // (sin auditoría). Cualquier otro error hace ROLLBACK y se propaga.
  async #insertAudited(sql: string, params: unknown[], event: ChangeEvent): Promise<InsertResult> {
    return inTransaction<InsertResult>(this.#pool, async (client) => {
      if ((await this.#statement(client, sql, params)) === "duplicado") {
        return { commit: false, result: "duplicado" };
      }
      await insertAuditChange(client, event);
      return { commit: true, result: "ok" };
    });
  }

  // Cambio sobre una fila existente: el UPDATE y su auditoría en una transacción. Sin fila afectada, ROLLBACK
  // y `no_encontrado`; con clave exacta repetida, ROLLBACK y `duplicado`; en ambos casos sin auditoría.
  async #changeAudited(sql: string, params: unknown[], event: ChangeEvent): Promise<UpdateResult> {
    return inTransaction<UpdateResult>(this.#pool, async (client) => {
      const applied = await this.#statement(client, sql, params);
      if (applied === "duplicado") return { commit: false, result: "duplicado" };
      if (applied !== 1) return { commit: false, result: "no_encontrado" };
      await insertAuditChange(client, event);
      return { commit: true, result: "ok" };
    });
  }

  // Ejecuta el cambio. Solo una violación de las claves exactas se traduce a `duplicado`; el resto se propaga.
  async #statement(
    client: Db,
    sql: string,
    params: unknown[],
  ): Promise<number | null | "duplicado"> {
    try {
      return (await client.query(sql, params)).rowCount;
    } catch (error) {
      if (isDuplicate(error)) return "duplicado";
      throw error;
    }
  }
}
