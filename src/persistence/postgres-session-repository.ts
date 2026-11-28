// Repositorio de sesiones de trabajo en PostgreSQL (Parte 12, migración 010). Implementa el mismo puerto que el
// repositorio en memoria y pasa la misma batería de pruebas (contrato).
// Reglas: consultas siempre parametrizadas ($1, $2…), nunca texto concatenado (AM-04); filtro por propietario y
// por sesiones no anuladas dentro de cada consulta, nunca después de cargar (POL-005). Usa el rol de la
// aplicación, que solo puede leer y escribir datos (AM-19).
import type pg from "pg";
import type { ChangeEvent } from "../domain/audit-changes.ts";
import { exceedsSimultaneous, type WorkSession } from "../domain/sessions/session.ts";
import type {
  CorrectResult,
  SessionRepository,
  StartResult,
} from "../domain/sessions/session-repository.ts";
import { inTransaction, insertAuditChange } from "./postgres-audit-changes.ts";

interface SessionRow {
  id: string;
  task_id: string;
  owner_id: string;
  started_at: Date;
  ended_at: Date | null;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
}

const toSession = (row: SessionRow): WorkSession => ({
  id: row.id,
  taskId: row.task_id,
  ownerId: row.owner_id,
  startedAt: row.started_at,
  endedAt: row.ended_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  deletedAt: row.deleted_at,
});

// Cerrojo asesor de transacción por técnico (mismo patrón que el límite de tareas de la migración 007): las
// iniciaciones y correcciones simultáneas del mismo técnico esperan en fila y cada una ve lo que confirmó la
// anterior; las de técnicos distintos no se esperan. Se suelta solo al terminar la transacción.
const LOCK_OWNER = "SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))";
const lockKey = (ownerId: string): string => `work_sessions:${ownerId}`;

type Db = Pick<pg.Pool, "query">;

// Cierre de mes (Parte 12, B2): cierra en `endedAt` las sesiones abiertas y no anuladas que empezaron en
// [from, before) y antes de `endedAt` (la restricción `ended_at > started_at` lo exige), y devuelve sus ids. Se
// ejecuta con el cliente de la transacción del cierre del mes para que todo sea atómico. Parametrizada.
export async function closeOpenSessionsStartedBetween(
  db: Db,
  from: Date,
  before: Date,
  endedAt: Date,
  updatedAt: Date,
): Promise<readonly string[]> {
  const { rows } = await db.query<{ id: string }>(
    `UPDATE app.work_sessions SET ended_at = $3, updated_at = $4
      WHERE deleted_at IS NULL AND ended_at IS NULL
        AND started_at >= $1 AND started_at < $2 AND started_at < $3
      RETURNING id`,
    [from, before, endedAt, updatedAt],
  );
  return rows.map((row) => row.id).sort();
}

export class PostgresSessionRepository implements SessionRepository {
  constructor(private readonly pool: pg.Pool) {}

  startWithinLimit(session: WorkSession, max: number): Promise<StartResult> {
    return inTransaction<StartResult>(this.pool, async (client) => {
      await client.query(LOCK_OWNER, [lockKey(session.ownerId)]);
      const { rows } = await client.query<SessionRow>(
        `SELECT id, task_id, owner_id, started_at, ended_at, created_at, updated_at, deleted_at FROM app.work_sessions
          WHERE owner_id = $1 AND ended_at IS NULL AND deleted_at IS NULL
          ORDER BY started_at, id`,
        [session.ownerId],
      );
      const existing = rows.find((row) => row.task_id === session.taskId);
      if (existing !== undefined) {
        return { commit: false, result: { kind: "existing", session: toSession(existing) } };
      }
      if (rows.length >= max) return { commit: false, result: { kind: "limit" } };
      await client.query(
        `INSERT INTO app.work_sessions (id, task_id, owner_id, started_at, ended_at, created_at, updated_at, deleted_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          session.id,
          session.taskId,
          session.ownerId,
          session.startedAt,
          session.endedAt,
          session.createdAt,
          session.updatedAt,
          session.deletedAt,
        ],
      );
      return { commit: true, result: { kind: "started", session } };
    });
  }

  async findActiveById(id: string, ownerId: string): Promise<WorkSession | null> {
    const { rows } = await this.pool.query<SessionRow>(
      `SELECT id, task_id, owner_id, started_at, ended_at, created_at, updated_at, deleted_at FROM app.work_sessions
        WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`,
      [id, ownerId],
    );
    return rows[0] === undefined ? null : toSession(rows[0]);
  }

  async findOpenByTask(taskId: string, ownerId: string): Promise<WorkSession | null> {
    const { rows } = await this.pool.query<SessionRow>(
      `SELECT id, task_id, owner_id, started_at, ended_at, created_at, updated_at, deleted_at FROM app.work_sessions
        WHERE task_id = $1 AND owner_id = $2 AND ended_at IS NULL AND deleted_at IS NULL`,
      [taskId, ownerId],
    );
    return rows[0] === undefined ? null : toSession(rows[0]);
  }

  async taskIdsWithSessions(
    ownerId: string,
    taskIds: readonly string[],
  ): Promise<ReadonlySet<string>> {
    if (taskIds.length === 0) return new Set();
    const { rows } = await this.pool.query<{ task_id: string }>(
      `SELECT DISTINCT task_id FROM app.work_sessions
        WHERE owner_id = $1 AND deleted_at IS NULL AND task_id = ANY($2::uuid[])`,
      [ownerId, taskIds],
    );
    return new Set(rows.map((row) => row.task_id));
  }

  async findOpenByOwner(ownerId: string): Promise<readonly WorkSession[]> {
    const { rows } = await this.pool.query<SessionRow>(
      `SELECT id, task_id, owner_id, started_at, ended_at, created_at, updated_at, deleted_at FROM app.work_sessions
        WHERE owner_id = $1 AND ended_at IS NULL AND deleted_at IS NULL
        ORDER BY started_at, id`,
      [ownerId],
    );
    return rows.map(toSession);
  }

  async findByOwnerBetween(ownerId: string, from: Date, to: Date): Promise<readonly WorkSession[]> {
    const { rows } = await this.pool.query<SessionRow>(
      `SELECT id, task_id, owner_id, started_at, ended_at, created_at, updated_at, deleted_at FROM app.work_sessions
        WHERE owner_id = $1 AND deleted_at IS NULL
          AND started_at < $3 AND (ended_at IS NULL OR ended_at > $2)
        ORDER BY started_at, id`,
      [ownerId, from, to],
    );
    return rows.map(toSession);
  }

  closeOpenStartedBetween(
    from: Date,
    before: Date,
    endedAt: Date,
    updatedAt: Date,
  ): Promise<readonly string[]> {
    return closeOpenSessionsStartedBetween(this.pool, from, before, endedAt, updatedAt);
  }

  async close(session: WorkSession): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE app.work_sessions SET ended_at = $3, updated_at = $4
        WHERE id = $1 AND owner_id = $2 AND ended_at IS NULL AND deleted_at IS NULL`,
      [session.id, session.ownerId, session.endedAt, session.updatedAt],
    );
    return result.rowCount === 1;
  }

  correctWithinLimit(
    session: WorkSession,
    event: ChangeEvent,
    max: number,
  ): Promise<CorrectResult> {
    return inTransaction<CorrectResult>(this.pool, async (client) => {
      await client.query(LOCK_OWNER, [lockKey(session.ownerId)]);
      const { rows } = await client.query<SessionRow>(
        `SELECT id, task_id, owner_id, started_at, ended_at, created_at, updated_at, deleted_at FROM app.work_sessions
          WHERE owner_id = $1 AND deleted_at IS NULL
            AND started_at < COALESCE($3::timestamptz, 'infinity'::timestamptz)
            AND (ended_at IS NULL OR ended_at > $2)`,
        [session.ownerId, session.startedAt, session.endedAt],
      );
      const stored = rows.find((row) => row.id === session.id);
      if (stored === undefined) {
        // La fila puede existir con otro intervalo (la consulta filtra por el NUEVO): se confirma aparte.
        const exists = await this.#isActive(client, session);
        if (!exists) return { commit: false, result: "not_found" };
      }
      if (exceedsSimultaneous(session, rows.map(toSession), max)) {
        return { commit: false, result: "limit" };
      }
      const updated = await client.query(
        `UPDATE app.work_sessions SET started_at = $3, ended_at = $4, updated_at = $5
          WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`,
        [session.id, session.ownerId, session.startedAt, session.endedAt, session.updatedAt],
      );
      if (updated.rowCount !== 1) return { commit: false, result: "not_found" };
      await insertAuditChange(client, event);
      return { commit: true, result: "applied" };
    });
  }

  async #isActive(db: Db, session: WorkSession): Promise<boolean> {
    const { rows } = await db.query(
      "SELECT 1 FROM app.work_sessions WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL",
      [session.id, session.ownerId],
    );
    return rows.length === 1;
  }

  deleteAudited(session: WorkSession, event: ChangeEvent): Promise<boolean> {
    return inTransaction<boolean>(this.pool, async (client) => {
      const updated = await client.query(
        `UPDATE app.work_sessions SET deleted_at = $3, updated_at = $4
          WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`,
        [session.id, session.ownerId, session.deletedAt, session.updatedAt],
      );
      if (updated.rowCount !== 1) return { commit: false, result: false };
      await insertAuditChange(client, event);
      return { commit: true, result: true };
    });
  }
}
