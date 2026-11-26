// Parte 10, T6: adaptador PostgreSQL de la auditoría de cambios, probado contra la base de pruebas. Cumple el
// contrato común y la base de datos impone la solo-inserción y las comprobaciones de la migración 006.
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ChangeEvent } from "../../src/domain/audit-changes.ts";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { PostgresAuditChanges } from "../../src/persistence/postgres-audit-changes.ts";
import { auditChangeEvent, auditChangesContract, newActor } from "./audit-changes-contract.ts";
import { appPool, migratorPool } from "./test-database.ts";

const MIGRATIONS = fileURLToPath(new URL("../../migrations/app", import.meta.url));

let migrator: pg.Pool;
let app: pg.Pool;
let log: PostgresAuditChanges;

beforeAll(async () => {
  migrator = migratorPool();
  app = appPool();
  await runMigrations(migrator, MIGRATIONS, "app");
  log = new PostgresAuditChanges(app);
});

afterAll(async () => {
  await app.end();
  await migrator.end();
});

interface Row {
  occurred_at: Date;
  actor: string;
  action: ChangeEvent["action"];
  resource_type: ChangeEvent["resourceType"];
  resource: string | null;
  before: ChangeEvent["before"];
  after: ChangeEvent["after"];
  reason: string | null;
  correlation: string | null;
}

async function readBy(actor: string): Promise<readonly ChangeEvent[]> {
  const { rows } = await app.query<Row>(
    `SELECT occurred_at, actor, action, resource_type, resource, before, after, reason, correlation
       FROM app.audit_changes WHERE actor = $1 ORDER BY id`,
    [actor],
  );
  return rows.map((row) => ({
    occurredAt: row.occurred_at,
    actor: row.actor,
    action: row.action,
    resourceType: row.resource_type,
    resource: row.resource,
    before: row.before,
    after: row.after,
    reason: row.reason,
    correlation: row.correlation,
  }));
}

async function errorCode(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    return (error as { code?: string }).code ?? "sin-codigo";
  }
}

auditChangesContract(() => ({ log, readBy }));

describe("auditoría de cambios en PostgreSQL", () => {
  it("la base de datos rechaza una consulta de detalle sin motivo", async () => {
    const actor = newActor();

    const code = await errorCode(
      log.record(
        auditChangeEvent(actor, {
          action: "consultar_detalle",
          resourceType: "consulta",
          reason: null,
        }),
      ),
    );

    expect(code).toBe("23514");
    expect(await readBy(actor)).toEqual([]);
  });

  it("la base de datos rechaza una acción desconocida", async () => {
    const actor = newActor();

    const code = await errorCode(
      log.record(auditChangeEvent(actor, { action: "leer" as unknown as ChangeEvent["action"] })),
    );

    expect(code).toBe("23514");
  });

  it.each([
    ["la aplicación", () => app],
    ["el dueño del esquema", () => migrator],
  ])("%s no puede modificar ni borrar una entrada", async (_rol, pool) => {
    const actor = newActor();
    await log.record(auditChangeEvent(actor));

    const alModificar = await errorCode(
      pool().query("UPDATE app.audit_changes SET reason = 'x' WHERE actor = $1", [actor]),
    );
    const alBorrar = await errorCode(
      pool().query("DELETE FROM app.audit_changes WHERE actor = $1", [actor]),
    );

    expect(alModificar).toBeDefined();
    expect(alBorrar).toBeDefined();
    expect(await readBy(actor)).toHaveLength(1);
  });
});
