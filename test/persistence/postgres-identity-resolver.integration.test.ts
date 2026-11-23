// Parte 7, C5 (decisión D-2): traducción de identidad en PostgreSQL (`identity.identities`), con el rol del
// servicio de identidad, contra la base de pruebas. Cumple el mismo contrato que la versión en memoria;
// index.ts la usará desde la Parte 8. Nunca se guardan tokens (D5): solo emisor, subject e identificador.
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { PostgresIdentityResolver } from "../../src/persistence/postgres-identity-resolver.ts";
import { identityResolverContract } from "./identity-resolver-contract.ts";
import { identityPool } from "./test-database.ts";

const MIGRATIONS = fileURLToPath(new URL("../../migrations/identity", import.meta.url));

let identity: pg.Pool;

beforeAll(async () => {
  identity = identityPool();
  await runMigrations(identity, MIGRATIONS, "identity");
});

beforeEach(async () => {
  await identity.query("DELETE FROM identity.identities WHERE issuer LIKE $1", [
    "http://localhost:818_/realms/prueba",
  ]);
});

afterAll(async () => {
  await identity.end();
});

identityResolverContract(() => new PostgresIdentityResolver(identity));

describe("traducción de identidad en PostgreSQL", () => {
  it("guarda solo emisor, subject e identificador interno", async () => {
    const resolver = new PostgresIdentityResolver(identity);
    const id = await resolver.resolve({
      issuer: "http://localhost:8180/realms/prueba",
      subject: "sintetico-9",
    });

    const { rows } = await identity.query(
      "SELECT issuer, subject, tecnico_id FROM identity.identities WHERE subject = $1",
      ["sintetico-9"],
    );

    expect(rows).toEqual([
      { issuer: "http://localhost:8180/realms/prueba", subject: "sintetico-9", tecnico_id: id },
    ]);
  });
});
