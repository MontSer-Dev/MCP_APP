// Pruebas de la herramienta de migraciones propia (ADR-002, revisión del 2026-11-21): aplica los ficheros
// .sql en orden de nombre, cada uno una sola vez y en una transacción, y anota cuáles se aplicaron.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { migratorPool } from "./test-database.ts";

let migrator: pg.Pool;
let dir: string;
// Prefijo único por ejecución: los ficheros y tablas de esta prueba no chocan con los reales.
const prefijo = `zz_prueba_${String(Date.now())}`;

const tablaExiste = async (tabla: string): Promise<boolean> =>
  (await migrator.query<{ t: string | null }>("SELECT to_regclass($1) AS t", [`app.${tabla}`]))
    .rows[0]?.t !== null;

beforeAll(() => {
  migrator = migratorPool();
});

afterAll(async () => {
  await migrator.end();
});

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "migraciones-"));
});

afterEach(async () => {
  rmSync(dir, { recursive: true, force: true });
  await migrator.query("DELETE FROM app.schema_migrations WHERE name LIKE $1", [`${prefijo}%`]);
  for (const sufijo of ["a", "b", "c"]) {
    await migrator.query(`DROP TABLE IF EXISTS app.${prefijo}_${sufijo}`);
  }
});

describe("herramienta de migraciones", () => {
  it("aplica los ficheros .sql en orden de nombre y devuelve cuáles aplicó", async () => {
    writeFileSync(join(dir, `${prefijo}_002.sql`), `CREATE TABLE app.${prefijo}_b (x int);`);
    writeFileSync(join(dir, `${prefijo}_001.sql`), `CREATE TABLE app.${prefijo}_a (x int);`);
    writeFileSync(join(dir, "notas.txt"), "no es una migración");

    const aplicadas = await runMigrations(migrator, dir);

    expect(aplicadas).toEqual([`${prefijo}_001.sql`, `${prefijo}_002.sql`]);
    expect(await tablaExiste(`${prefijo}_a`)).toBe(true);
    expect(await tablaExiste(`${prefijo}_b`)).toBe(true);
  });

  it("no vuelve a aplicar una migración ya aplicada", async () => {
    writeFileSync(join(dir, `${prefijo}_001.sql`), `CREATE TABLE app.${prefijo}_a (x int);`);
    await runMigrations(migrator, dir);

    await expect(runMigrations(migrator, dir)).resolves.toEqual([]);
  });

  it("si un fichero falla, lo deshace entero, no lo anota y avisa con su nombre", async () => {
    writeFileSync(join(dir, `${prefijo}_001.sql`), `CREATE TABLE app.${prefijo}_a (x int);`);
    writeFileSync(
      join(dir, `${prefijo}_002.sql`),
      `CREATE TABLE app.${prefijo}_c (x int); SELECT * FROM tabla_que_no_existe;`,
    );

    await expect(runMigrations(migrator, dir)).rejects.toThrow(`${prefijo}_002.sql`);
    expect(await tablaExiste(`${prefijo}_a`)).toBe(true);
    expect(await tablaExiste(`${prefijo}_c`)).toBe(false);
    await expect(runMigrations(migrator, dir)).rejects.toThrow(`${prefijo}_002.sql`);
  });
});
