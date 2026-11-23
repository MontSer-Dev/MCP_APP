// Parte 7, C5: carrera de dos primeros accesos en PostgreSQL. Se fuerza el caso difícil: otra transacción
// inserta la misma tupla y confirma mientras nuestra sentencia espera por el conflicto. En READ COMMITTED,
// nuestro SELECT no ve esa fila (instantánea de la sentencia); el adaptador debe leerla con una sentencia
// nueva en lugar de fallar.
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { PostgresIdentityResolver } from "../../src/persistence/postgres-identity-resolver.ts";
import { identityPool } from "./test-database.ts";

const MIGRATIONS = fileURLToPath(new URL("../../migrations/identity", import.meta.url));
const TUPLA = { issuer: "http://localhost:8189/realms/carrera", subject: "sintetico-carrera" };
const SUYO = "3333aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

let identity: pg.Pool;

beforeAll(async () => {
  identity = identityPool();
  await runMigrations(identity, MIGRATIONS, "identity");
  await identity.query("DELETE FROM identity.identities WHERE issuer = $1", [TUPLA.issuer]);
});

afterAll(async () => {
  await identity.query("DELETE FROM identity.identities WHERE issuer = $1", [TUPLA.issuer]);
  await identity.end();
});

describe("primer acceso simultáneo en PostgreSQL", () => {
  it("si otra transacción da de alta la tupla a la vez, devuelve su identificador", async () => {
    const otra = await identity.connect();
    try {
      await otra.query("BEGIN");
      await otra.query(
        "INSERT INTO identity.identities (issuer, subject, tecnico_id) VALUES ($1, $2, $3)",
        [TUPLA.issuer, TUPLA.subject, SUYO],
      );
      // Nuestra sentencia queda esperando por el conflicto hasta que la otra confirma.
      const nuestra = new PostgresIdentityResolver(identity).resolve(TUPLA);
      await new Promise((resolve) => setTimeout(resolve, 200));
      await otra.query("COMMIT");

      expect(await nuestra).toBe(SUYO);
    } finally {
      otra.release();
    }
  });
});
