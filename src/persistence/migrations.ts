// Herramienta de migraciones propia (ADR-002, revisión del 2026-11-21). Aplica los ficheros .sql de un
// directorio en orden de nombre, cada uno una sola vez y en una transacción, y anota cuáles se aplicaron
// en la tabla de control de su esquema. Se ejecuta con el rol dueño de ese esquema (migraciones para app,
// servicio de identidad para identity), nunca con el rol de la aplicación.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type pg from "pg";

export type MigrationSchema = "app" | "identity";

export interface MigrationOptions {
  // Cuánto se espera, como mucho, a que termine otra migración en curso (por defecto, 30 segundos).
  readonly lockTimeoutMs?: number;
}

// Consultas fijas por esquema: el nombre del esquema nunca se concatena en el texto SQL.
const CONTROL_QUERIES: Readonly<
  Record<MigrationSchema, { create: string; list: string; record: string }>
> = {
  app: {
    create:
      "CREATE TABLE IF NOT EXISTS app.schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    list: "SELECT name FROM app.schema_migrations",
    record: "INSERT INTO app.schema_migrations (name) VALUES ($1)",
  },
  identity: {
    create:
      "CREATE TABLE IF NOT EXISTS identity.schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    list: "SELECT name FROM identity.schema_migrations",
    record: "INSERT INTO identity.schema_migrations (name) VALUES ($1)",
  },
};

// Bloqueo consultivo de PostgreSQL: si dos procesos migran a la vez, el segundo espera al primero.
const MIGRATION_LOCK_ID = 735_240_101;
const DEFAULT_LOCK_TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 100;

export async function runMigrations(
  pool: pg.Pool,
  directory: string,
  schema: MigrationSchema = "app",
  options: MigrationOptions = {},
): Promise<string[]> {
  const queries = CONTROL_QUERIES[schema];
  const files = readdirSync(directory)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  const client = await pool.connect();
  let locked = false;
  let brokenConnection = false;
  try {
    await acquireLock(client, options.lockTimeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS);
    locked = true;
    await client.query(queries.create);
    const { rows } = await client.query<{ name: string }>(queries.list);
    const alreadyApplied = new Set(rows.map((row) => row.name));
    const applied: string[] = [];
    for (const file of files) {
      if (alreadyApplied.has(file)) continue;
      await applyInTransaction(
        client,
        queries.record,
        file,
        readFileSync(join(directory, file), "utf8"),
      );
      applied.push(file);
    }
    return applied;
  } finally {
    // Desbloquear nunca impide liberar la conexión ni oculta el error de una migración (avisos R1-002 y
    // R4-001). Si el desbloqueo falla, la conexión se descarta: PostgreSQL suelta el bloqueo al cerrarla.
    if (locked) {
      try {
        await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_ID]);
      } catch {
        brokenConnection = true;
      }
    }
    client.release(brokenConnection ? true : undefined);
  }
}

// Espera el bloqueo con límite (avisos R3-002 y R4-002): sin él, un despliegue podría quedarse colgado
// para siempre detrás de otra migración.
async function acquireLock(client: pg.PoolClient, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const { rows } = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock($1) AS locked",
      [MIGRATION_LOCK_ID],
    );
    if (rows[0]?.locked === true) return;
    if (Date.now() >= deadline) {
      throw new Error(
        `Hay otra migración en curso: no se obtuvo el bloqueo en ${String(timeoutMs)} ms.`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

// El contenido del fichero es SQL del repositorio, revisado en la PR; nunca llega de fuera.
async function applyInTransaction(
  client: pg.PoolClient,
  recordQuery: string,
  file: string,
  sql: string,
): Promise<void> {
  try {
    await client.query("BEGIN");
    await client.query(sql);
    await client.query(recordQuery, [file]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    const detail = error instanceof Error ? error.message : "error desconocido";
    throw new Error(`La migración ${file} falló: ${detail}`, { cause: error });
  }
}
