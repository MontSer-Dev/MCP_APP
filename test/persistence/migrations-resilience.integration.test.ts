// Resiliencia de la herramienta de migraciones (avisos R1-002, R3-002, R4-001 y R4-002 de la revisión de
// la PR B): la conexión siempre se libera aunque falle el desbloqueo, y la espera del bloqueo tiene límite.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { migratorPool } from "./test-database.ts";

const MIGRATION_LOCK_ID = 735_240_101;
let migrator: pg.Pool;
let vacio: string;

beforeAll(() => {
  migrator = migratorPool();
  vacio = mkdtempSync(join(tmpdir(), "migraciones-vacio-"));
});

afterAll(async () => {
  rmSync(vacio, { recursive: true, force: true });
  await migrator.end();
});

describe("resiliencia de la herramienta de migraciones", () => {
  it("si otro proceso tiene el bloqueo, espera como mucho el límite y avisa", async () => {
    const otro = await migrator.connect();
    await otro.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_ID]);
    try {
      await expect(runMigrations(migrator, vacio, "app", { lockTimeoutMs: 200 })).rejects.toThrow(
        /otra migración/,
      );
    } finally {
      await otro.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_ID]);
      otro.release();
    }
  });

  it("si falla el desbloqueo, descarta la conexión (PostgreSQL suelta el bloqueo al cerrarla)", async () => {
    const real = await migrator.connect();
    const release = vi.fn((destroy?: boolean | Error) => {
      real.release(destroy === true ? true : undefined);
    });
    const cliente = {
      query: (text: string, values?: unknown[]) =>
        text.includes("pg_advisory_unlock")
          ? Promise.reject(new Error("conexión perdida"))
          : real.query(text, values),
      release,
    };
    const pool = { connect: () => Promise.resolve(cliente) } as unknown as pg.Pool;

    await expect(runMigrations(pool, vacio, "app")).resolves.toEqual([]);
    expect(release).toHaveBeenCalledWith(true);
  });

  it("si falla una migración y también el desbloqueo, el error que llega es el de la migración", async () => {
    const dir = mkdtempSync(join(tmpdir(), "migraciones-rota-"));
    writeFileSync(join(dir, "zz_rota_001.sql"), "SELECT * FROM tabla_que_no_existe;");
    const real = await migrator.connect();
    const cliente = {
      query: (text: string, values?: unknown[]) =>
        text.includes("pg_advisory_unlock")
          ? Promise.reject(new Error("conexión perdida"))
          : real.query(text, values),
      release: (destroy?: boolean) => {
        real.release(destroy === true ? true : undefined);
      },
    };
    const pool = { connect: () => Promise.resolve(cliente) } as unknown as pg.Pool;

    try {
      await expect(runMigrations(pool, dir, "app")).rejects.toThrow(/zz_rota_001\.sql/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
