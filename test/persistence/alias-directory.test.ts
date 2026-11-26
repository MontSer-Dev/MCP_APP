// Parte 12 (D5): los dos directorios de alias cumplen lo mismo. El de memoria asigna el siguiente alias libre y
// lo conserva; el de PostgreSQL solo lee el alias de app.users y omite a quien no tiene.
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InMemoryAliasDirectory } from "../../src/persistence/in-memory-alias-directory.ts";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { PostgresAliasDirectory } from "../../src/persistence/postgres-alias-directory.ts";
import { appPool, migratorPool } from "./test-database.ts";

const MIGRATIONS = fileURLToPath(new URL("../../migrations/app", import.meta.url));

describe("InMemoryAliasDirectory", () => {
  it("asigna TEC-0001, TEC-0002… en orden y conserva el alias de cada técnico", async () => {
    const directory = new InMemoryAliasDirectory();
    const first = randomUUID();
    const second = randomUUID();

    const a = await directory.aliasesFor([first, second]);
    const b = await directory.aliasesFor([second, first]);

    expect(a.get(first)).toBe("TEC-0001");
    expect(a.get(second)).toBe("TEC-0002");
    expect(b.get(first)).toBe("TEC-0001");
    expect(b.get(second)).toBe("TEC-0002");
  });

  it("sin técnicos devuelve un mapa vacío", async () => {
    expect((await new InMemoryAliasDirectory().aliasesFor([])).size).toBe(0);
  });
});

describe("PostgresAliasDirectory", () => {
  let app: pg.Pool;
  let migrator: pg.Pool;

  beforeAll(async () => {
    app = appPool();
    migrator = migratorPool();
    await runMigrations(migrator, MIGRATIONS, "app");
  });

  afterAll(async () => {
    await app.end();
    await migrator.end();
  });

  it("devuelve el alias de quien lo tiene y omite a quien no", async () => {
    const withAlias = randomUUID();
    const withoutAlias = randomUUID();
    // El alias es único en toda la base compartida: un número aleatorio de 7 cifras.
    const suffix = String(Math.floor(Math.random() * 9_000_000) + 1_000_000);
    await migrator.query("INSERT INTO app.users (tecnico_id, alias) VALUES ($1, $2)", [
      withAlias,
      `TEC-${suffix}`,
    ]);
    await migrator.query("INSERT INTO app.users (tecnico_id) VALUES ($1)", [withoutAlias]);

    const aliases = await new PostgresAliasDirectory(app).aliasesFor([
      withAlias,
      withoutAlias,
      randomUUID(),
    ]);

    expect(aliases.get(withAlias)).toBe(`TEC-${suffix}`);
    expect(aliases.has(withoutAlias)).toBe(false);
    expect(aliases.size).toBe(1);
  });

  it("sin técnicos devuelve un mapa vacío", async () => {
    expect((await new PostgresAliasDirectory(app).aliasesFor([])).size).toBe(0);
  });
});
