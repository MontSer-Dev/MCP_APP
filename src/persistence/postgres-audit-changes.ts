// Adaptador PostgreSQL de la auditoría de cambios (Parte 10, T6). INSERT parametrizado sobre
// app.audit_changes (migración 006), una tabla de solo inserción. Este adaptador no ofrece ninguna operación
// de modificar ni de borrar.
import type pg from "pg";
import type { AuditChangeLog, ChangeEvent } from "../domain/audit-changes.ts";

// Texto fijo: lo comparten el adaptador de auditoría y las transacciones que cambian un dato y lo auditan
// (S9), para que haya un solo INSERT.
const INSERT = `INSERT INTO app.audit_changes
  (occurred_at, actor, action, resource_type, resource, before, after, reason, correlation)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`;

const toJson = (values: ChangeEvent["before"]): string | null =>
  values === null ? null : JSON.stringify(values);

// Inserta la entrada con la consulta dada: el pool (una operación suelta) o la conexión de una transacción.
export async function insertAuditChange(
  db: Pick<pg.Pool, "query">,
  event: ChangeEvent,
): Promise<void> {
  await db.query(INSERT, [
    event.occurredAt,
    event.actor,
    event.action,
    event.resourceType,
    event.resource,
    toJson(event.before),
    toJson(event.after),
    event.reason,
    event.correlation,
  ]);
}

// Ejecuta `work` en una transacción con una sola conexión (S9). `work` dice si se confirma: con false se
// hace ROLLBACK y se devuelve su resultado. Si algo lanza, ROLLBACK y el error original se propaga; si el
// ROLLBACK también falla, la conexión se descarta en vez de volver al pool (mismo patrón que
// `insertWithinLimit`).
export async function inTransaction<T>(
  pool: Pick<pg.Pool, "connect">,
  work: (client: pg.PoolClient) => Promise<{ commit: boolean; result: T }>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { commit, result } = await work(client);
    await client.query(commit ? "COMMIT" : "ROLLBACK");
    client.release();
    return result;
  } catch (error) {
    const rolledBack = await client.query("ROLLBACK").then(
      () => true,
      () => false,
    );
    client.release(rolledBack ? undefined : true);
    throw error;
  }
}

export class PostgresAuditChanges implements AuditChangeLog {
  // Sin «parámetro de propiedad» (`private readonly pool` en el constructor): la imagen ejecuta el comando de
  // importación con Node sin compilar y Node lo rechaza (test/import/strip-only-syntax.test.ts).
  private readonly pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  async record(event: ChangeEvent): Promise<void> {
    await insertAuditChange(this.pool, event);
  }

  // Retención (decisión A5): borra las entradas anteriores a `cutoff`, que debe estar en el pasado, y devuelve
  // cuántas ha borrado. Solo funciona con el pool del dueño del esquema: el rol de la aplicación no puede
  // ejecutar la purga (migración 008). El plazo lo decide la persona responsable, no el código.
  async purgeBefore(cutoff: Date): Promise<number> {
    const { rows } = await this.pool.query<{ borradas: string }>(
      "SELECT app.purge_audit_changes($1) AS borradas",
      [cutoff],
    );
    return Number(rows[0]?.borradas ?? 0);
  }
}
