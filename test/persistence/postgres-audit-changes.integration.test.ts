// Parte 10, T6: adaptador PostgreSQL de la auditoría de cambios, probado contra la base de pruebas. Cumple el
// contrato común y la base de datos impone la solo-inserción y las comprobaciones de la migración 006.
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ChangeEvent } from "../../src/domain/audit-changes.ts";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { PostgresAuditChanges } from "../../src/persistence/postgres-audit-changes.ts";
import {
  auditChangeEvent,
  auditChangesContract,
  newActor,
  readAuditBy,
} from "./audit-changes-contract.ts";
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

const readBy = (actor: string): Promise<readonly ChangeEvent[]> => readAuditBy(app, actor);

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

  // Retención (decisión A5, L24): purga por fecha de corte en el pasado, como la de app.audit_events. La
  // hace el dueño del esquema; el plazo lo fija la persona responsable con el DPO, no el código.
  describe("purga por fecha de corte", () => {
    const purger = (): PostgresAuditChanges => new PostgresAuditChanges(migrator);
    const antiguo = new Date("2020-01-01T00:00:00.000Z");
    const reciente = new Date("2026-11-22T10:00:00.000Z");

    it("borra solo las entradas anteriores a la fecha de corte y dice cuántas", async () => {
      const actor = newActor();
      await log.record(auditChangeEvent(actor, { occurredAt: antiguo }));
      await log.record(auditChangeEvent(actor, { occurredAt: reciente }));

      const borradas = await purger().purgeBefore(new Date("2021-01-01T00:00:00.000Z"));

      expect(borradas).toBeGreaterThanOrEqual(1);
      expect((await readBy(actor)).map((e) => e.occurredAt.toISOString())).toEqual([
        reciente.toISOString(),
      ]);
    });

    it("no acepta una fecha de corte en el futuro", async () => {
      const actor = newActor();
      await log.record(auditChangeEvent(actor));

      const code = await errorCode(purger().purgeBefore(new Date(Date.now() + 60_000)));

      expect(code).toBeDefined();
      expect(await readBy(actor)).toHaveLength(1);
    });

    it("la aplicación no tiene permiso para purgar ni para borrar", async () => {
      const actor = newActor();
      await log.record(auditChangeEvent(actor, { occurredAt: antiguo }));

      const alPurgar = await errorCode(log.purgeBefore(new Date("2021-01-01T00:00:00.000Z")));
      const alBorrar = await errorCode(
        app.query("DELETE FROM app.audit_changes WHERE actor = $1", [actor]),
      );

      expect(alPurgar).toBe("42501");
      expect(alBorrar).toBe("42501");
      expect(await readBy(actor)).toHaveLength(1);
    });

    it("tras purgar, el dueño sigue sin poder borrar ni modificar a mano", async () => {
      const actor = newActor();
      await log.record(auditChangeEvent(actor, { occurredAt: antiguo }));
      await purger().purgeBefore(new Date("2021-01-01T00:00:00.000Z"));
      const otro = newActor();
      await log.record(auditChangeEvent(otro, { occurredAt: antiguo }));

      const alBorrar = await errorCode(
        migrator.query("DELETE FROM app.audit_changes WHERE actor = $1", [otro]),
      );
      const alModificar = await errorCode(
        migrator.query("UPDATE app.audit_changes SET reason = 'x' WHERE actor = $1", [otro]),
      );

      expect(alBorrar).toBeDefined();
      expect(alModificar).toBeDefined();
      expect(await readBy(otro)).toHaveLength(1);
    });
  });
});
