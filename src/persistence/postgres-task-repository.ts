// Repositorio de tareas en PostgreSQL (Parte 3, ADR-002). Implementa el mismo puerto que el repositorio
// en memoria y pasa la misma batería de pruebas.
// Reglas: consultas siempre parametrizadas ($1, $2…), nunca texto concatenado (AM-04); filtro por
// propietario y por tareas activas dentro de cada consulta, nunca después de cargar (POL-005, LC4). Usa el
// rol de la aplicación, que solo puede leer y escribir datos (AM-19).
import type pg from "pg";
import {
  type Priority,
  type Status,
  type Task,
  type TaskFilters,
  type TaskPage,
} from "../domain/task.ts";
import {
  assertPageLimit,
  type TaskRepository,
  type TaskSummaryRow,
} from "../domain/task-repository.ts";
import { type ChangeEvent } from "../domain/audit-changes.ts";
import { type VisibleSet } from "../domain/team.ts";
import { inTransaction, insertAuditChange } from "./postgres-audit-changes.ts";

interface TaskRow {
  id: string;
  owner_id: string;
  title: string;
  description: string | null;
  priority: Priority;
  status: Status;
  due_date: string | null;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
  // Parte 12 (S5, migración 010): NULL = sin vínculo.
  client_id: string | null;
  subclient_id: string | null;
  budget_id: string | null;
  project_id: string | null;
  block_id: string | null;
}

// Parte 12: los vínculos van en el mismo orden en INSERT y UPDATE (cliente, subcliente, presupuesto,
// proyecto, bloque); la tarea sin vínculo guarda NULL.
const linkValues = (task: Task): (string | null)[] => [
  task.clientId ?? null,
  task.subclientId ?? null,
  task.budgetId ?? null,
  task.projectId ?? null,
  task.blockId ?? null,
];

// La fecha límite se lee como texto AAAA-MM-DD (due_date::text): así no depende de la zona horaria.
// Los vínculos NULL no se devuelven como campo: la tarea sin vínculo es la misma que antes de la Parte 12.
const toTask = (row: TaskRow): Task => ({
  id: row.id,
  ownerId: row.owner_id,
  title: row.title,
  description: row.description,
  priority: row.priority,
  status: row.status,
  dueDate: row.due_date,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  deletedAt: row.deleted_at,
  ...(row.client_id === null ? {} : { clientId: row.client_id }),
  ...(row.subclient_id === null ? {} : { subclientId: row.subclient_id }),
  ...(row.budget_id === null ? {} : { budgetId: row.budget_id }),
  ...(row.project_id === null ? {} : { projectId: row.project_id }),
  ...(row.block_id === null ? {} : { blockId: row.block_id }),
});

// Consultas de conjunto visible (Parte 10). Son texto fijo, sin interpolación (AM-04): los valores viajan
// como parámetros. El conjunto visible son cuatro parámetros consecutivos: sin restricción (boolean),
// propietarios (uuid[]) y desde/hasta (timestamptz[], null = sin límite). Ventana [desde, hasta) sobre
// created_at. Por id: $1 = id, $2 a $5 = conjunto visible.
interface SummaryRow {
  client_id: string | null;
  pending: number;
  completed: number;
  overdue: number;
}

// Resumen de tareas activas por cliente (cierre de la Parte 13). El `::int` evita que el recuento llegue como texto.
const SELECT_SUMMARY = `SELECT client_id,
  count(*) FILTER (WHERE status = 'pendiente')::int AS pending,
  count(*) FILTER (WHERE status = 'completada')::int AS completed,
  count(*) FILTER (WHERE status = 'pendiente' AND due_date IS NOT NULL AND due_date < $1::date)::int AS overdue
  FROM app.tasks
  WHERE deleted_at IS NULL
  GROUP BY client_id`;

const SELECT_VISIBLE_BY_ID = `SELECT id, owner_id, title, description, priority, status, due_date::text AS due_date,
  created_at, updated_at, deleted_at, client_id, subclient_id, budget_id, project_id, block_id
  FROM app.tasks
  WHERE id = $1 AND deleted_at IS NULL
    AND ($2::boolean OR EXISTS (
      SELECT 1 FROM unnest($3::uuid[], $4::timestamptz[], $5::timestamptz[])
        AS w(owner_id, from_at, to_at)
      WHERE w.owner_id = app.tasks.owner_id
        AND (w.from_at IS NULL OR app.tasks.created_at >= w.from_at)
        AND (w.to_at IS NULL OR app.tasks.created_at < w.to_at)))`;

// Listado: $1 a $4 = conjunto visible, $5 = estado, $6 = prioridad, $7 = tope.
const SELECT_VISIBLE_LIST = `SELECT id, owner_id, title, description, priority, status, due_date::text AS due_date,
  created_at, updated_at, deleted_at, client_id, subclient_id, budget_id, project_id, block_id,
  count(*) OVER ()::int AS total
  FROM app.tasks
  WHERE deleted_at IS NULL
    AND ($1::boolean OR EXISTS (
      SELECT 1 FROM unnest($2::uuid[], $3::timestamptz[], $4::timestamptz[])
        AS w(owner_id, from_at, to_at)
      WHERE w.owner_id = app.tasks.owner_id
        AND (w.from_at IS NULL OR app.tasks.created_at >= w.from_at)
        AND (w.to_at IS NULL OR app.tasks.created_at < w.to_at)))
    AND ($5::text IS NULL OR status = $5)
    AND ($6::text IS NULL OR priority = $6)
  ORDER BY created_at, id
  LIMIT $7`;

function visibleParams(visible: VisibleSet): [boolean, string[], (Date | null)[], (Date | null)[]] {
  if (visible.kind === "all") return [true, [], [], []];
  return [
    false,
    visible.windows.map((w) => w.ownerId),
    visible.windows.map((w) => w.from),
    visible.windows.map((w) => w.to),
  ];
}

export class PostgresTaskRepository implements TaskRepository {
  readonly #pool: Pick<pg.Pool, "query" | "connect">;

  // Solo necesita enviar consultas y abrir transacciones: así las pruebas pueden inspeccionarlas (POL-005).
  constructor(pool: Pick<pg.Pool, "query" | "connect">) {
    this.#pool = pool;
  }

  async insert(task: Task): Promise<void> {
    await this.#pool.query(
      `INSERT INTO app.tasks (id, owner_id, title, description, priority, status, due_date, created_at, updated_at, deleted_at,
         client_id, subclient_id, budget_id, project_id, block_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [
        task.id,
        task.ownerId,
        task.title,
        task.description,
        task.priority,
        task.status,
        task.dueDate,
        task.createdAt,
        task.updatedAt,
        task.deletedAt,
        ...linkValues(task),
      ],
    );
  }

  // Contar e insertar en una sola transacción, con un bloqueo por propietario (C12): las altas simultáneas
  // del mismo propietario esperan en fila y la segunda ya ve la primera; las de propietarios distintos no
  // se esperan entre sí. El bloqueo se suelta solo al terminar la transacción.
  async insertWithinLimit(task: Task, max: number): Promise<boolean> {
    const client = await this.#pool.connect();
    try {
      const inserted = await this.#insertWithinLimitIn(client, task, max);
      client.release();
      return inserted;
    } catch (error) {
      // Si también falla el ROLLBACK (conexión perdida), la conexión se descarta en vez de volver al pool,
      // y el error que llega es el original, no el del ROLLBACK (revisión de la PR C).
      const rolledBack = await client.query("ROLLBACK").then(
        () => true,
        () => false,
      );
      client.release(rolledBack ? undefined : true);
      throw error;
    }
  }

  // Pasos de la transacción; quien la llama decide qué hacer con la conexión si algo falla.
  async #insertWithinLimitIn(client: pg.PoolClient, task: Task, max: number): Promise<boolean> {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))", [
      task.ownerId,
    ]);
    const { rows } = await client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM app.tasks WHERE owner_id = $1 AND deleted_at IS NULL",
      [task.ownerId],
    );
    if ((rows[0]?.count ?? 0) >= max) {
      await client.query("ROLLBACK");
      return false;
    }
    await client.query(
      `INSERT INTO app.tasks (id, owner_id, title, description, priority, status, due_date, created_at, updated_at, deleted_at,
         client_id, subclient_id, budget_id, project_id, block_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [
        task.id,
        task.ownerId,
        task.title,
        task.description,
        task.priority,
        task.status,
        task.dueDate,
        task.createdAt,
        task.updatedAt,
        task.deletedAt,
        ...linkValues(task),
      ],
    );
    await client.query("COMMIT");
    return true;
  }

  // Solo se aplica sobre una tarea activa del mismo propietario: nunca resucita una borrada (R1-001).
  async update(task: Task): Promise<boolean> {
    return (await this.#updateIn(this.#pool, task)) === 1;
  }

  // S9 (L18): el cambio y su auditoría en una sola transacción. Si el cambio no afecta a ninguna fila, ROLLBACK
  // y no se registra nada; si falla el INSERT de auditoría, ROLLBACK y la tarea queda como estaba.
  async updateAudited(task: Task, event: ChangeEvent): Promise<boolean> {
    return inTransaction(this.#pool, async (client) => {
      if ((await this.#updateIn(client, task)) !== 1) return { commit: false, result: false };
      await insertAuditChange(client, event);
      return { commit: true, result: true };
    });
  }

  // El mismo UPDATE para la operación suelta (pool) y para la transacción (conexión): devuelve las filas.
  async #updateIn(db: Pick<pg.Pool, "query">, task: Task): Promise<number | null> {
    const result = await db.query(
      `UPDATE app.tasks
       SET title = $3, description = $4, priority = $5, status = $6, due_date = $7, updated_at = $8, deleted_at = $9,
         client_id = $10, subclient_id = $11, budget_id = $12, project_id = $13, block_id = $14
       WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`,
      [
        task.id,
        task.ownerId,
        task.title,
        task.description,
        task.priority,
        task.status,
        task.dueDate,
        task.updatedAt,
        task.deletedAt,
        ...linkValues(task),
      ],
    );
    return result.rowCount;
  }

  async findActiveById(id: string, ownerId: string): Promise<Task | null> {
    const { rows } = await this.#pool.query<TaskRow>(
      `SELECT id, owner_id, title, description, priority, status, due_date::text AS due_date,
  created_at, updated_at, deleted_at, client_id, subclient_id, budget_id, project_id, block_id
       FROM app.tasks WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`,
      [id, ownerId],
    );
    const row = rows[0];
    return row === undefined ? null : toTask(row);
  }

  async findByIds(ids: readonly string[]): Promise<readonly Task[]> {
    if (ids.length === 0) return [];
    const { rows } = await this.#pool.query<TaskRow>(
      `SELECT id, owner_id, title, description, priority, status, due_date::text AS due_date,
  created_at, updated_at, deleted_at, client_id, subclient_id, budget_id, project_id, block_id
       FROM app.tasks WHERE id = ANY($1::uuid[]) ORDER BY created_at, id`,
      [[...new Set(ids)]],
    );
    return rows.map(toTask);
  }

  async countActiveByOwner(ownerId: string): Promise<number> {
    const { rows } = await this.#pool.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM app.tasks WHERE owner_id = $1 AND deleted_at IS NULL",
      [ownerId],
    );
    return rows[0]?.count ?? 0;
  }

  // El total se calcula antes del LIMIT con una función de ventana: una sola consulta.
  async findActiveByOwner(ownerId: string, filters: TaskFilters, limit: number): Promise<TaskPage> {
    assertPageLimit(limit);
    const { rows } = await this.#pool.query<TaskRow & { total: number }>(
      `SELECT id, owner_id, title, description, priority, status, due_date::text AS due_date,
  created_at, updated_at, deleted_at, client_id, subclient_id, budget_id, project_id, block_id,
         count(*) OVER ()::int AS total
       FROM app.tasks
       WHERE owner_id = $1 AND deleted_at IS NULL
         AND ($2::text IS NULL OR status = $2)
         AND ($3::text IS NULL OR priority = $3)
       ORDER BY created_at, id
       LIMIT $4`,
      [ownerId, filters.status ?? null, filters.priority ?? null, limit],
    );
    return { tasks: rows.map(toTask), total: rows[0]?.total ?? 0 };
  }

  // Parte 10 (S5): el conjunto visible viaja en la consulta como tres arrays paralelos (propietario, desde,
  // hasta) que se abren con unnest; nunca se carga todo para filtrar después.
  // Texto fijo, sin interpolación (AM-04): `hoy` viaja como parámetro. Solo cuenta; no lee propietarios ni títulos.
  async summarizeActive(hoy: string): Promise<readonly TaskSummaryRow[]> {
    const { rows } = await this.#pool.query<SummaryRow>(SELECT_SUMMARY, [hoy]);
    return rows.map((row) => ({
      clientId: row.client_id,
      pending: row.pending,
      completed: row.completed,
      overdue: row.overdue,
    }));
  }

  async findActiveVisibleById(id: string, visible: VisibleSet): Promise<Task | null> {
    const { rows } = await this.#pool.query<TaskRow>(SELECT_VISIBLE_BY_ID, [
      id,
      ...visibleParams(visible),
    ]);
    const row = rows[0];
    return row === undefined ? null : toTask(row);
  }

  async findActiveVisible(
    visible: VisibleSet,
    filters: TaskFilters,
    limit: number,
  ): Promise<TaskPage> {
    assertPageLimit(limit);
    const { rows } = await this.#pool.query<TaskRow & { total: number }>(SELECT_VISIBLE_LIST, [
      ...visibleParams(visible),
      filters.status ?? null,
      filters.priority ?? null,
      limit,
    ]);
    return { tasks: rows.map(toTask), total: rows[0]?.total ?? 0 };
  }
}
