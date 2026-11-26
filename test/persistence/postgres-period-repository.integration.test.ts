// Parte 10, T5: repositorio de periodos en PostgreSQL (app.month_periods, migración 006), con el rol de la
// aplicación contra la base de pruebas. Cumple el mismo contrato que la versión en memoria. Cada prueba usa
// su propio usuario y un mes propio: las filas no se limpian entre pruebas.
import { randomInt, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { PostgresPeriodRepository } from "../../src/persistence/postgres-period-repository.ts";
import {
  auditedPeriodRepositoryContract,
  periodRepositoryContract,
} from "./period-repository-contract.ts";
import { readAuditBy } from "./audit-changes-contract.ts";
import { appPool, migratorPool } from "./test-database.ts";

const MIGRATIONS = fileURLToPath(new URL("../../migrations/app", import.meta.url));

let migrator: pg.Pool;
let app: pg.Pool;

beforeAll(async () => {
  migrator = migratorPool();
  app = appPool();
  await runMigrations(migrator, MIGRATIONS, "app");
});

afterAll(async () => {
  await app.end();
  await migrator.end();
});

// changed_by referencia a app.users: se da de alta un usuario sintético con un alias propio.
async function nuevoUsuario(): Promise<string> {
  const userId = randomUUID();
  const alias = `TEC-${String(randomInt(1_000_000, 100_000_000))}`;
  await app.query("INSERT INTO app.users (tecnico_id, alias) VALUES ($1, $2)", [userId, alias]);
  return userId;
}

periodRepositoryContract(async () => ({
  repository: new PostgresPeriodRepository(app),
  userId: await nuevoUsuario(),
}));

auditedPeriodRepositoryContract(async () => ({
  repository: new PostgresPeriodRepository(app),
  userId: await nuevoUsuario(),
  auditOf: (actor) => readAuditBy(app, actor),
  // resource de más de 64 caracteres: viola el CHECK de app.audit_changes.
  eventoQueFalla: (base) => ({ ...base, resource: "x".repeat(65) }),
}));

describe("repositorio de periodos en PostgreSQL", () => {
  it("guarda quién y cuándo cambió el estado, con una sola fila por mes", async () => {
    const repository = new PostgresPeriodRepository(app);
    const userId = await nuevoUsuario();
    const otroId = await nuevoUsuario();
    const month = "4500-06-01";

    await repository.setState({
      month,
      state: "cerrado",
      changedBy: userId,
      changedAt: new Date("2026-12-01T09:00:00.000Z"),
    });
    await repository.setState({
      month,
      state: "abierto",
      changedBy: otroId,
      changedAt: new Date("2026-12-02T09:00:00.000Z"),
    });

    const { rows } = await app.query<{ state: string; changed_at: Date; changed_by: string }>(
      "SELECT state, changed_at, changed_by FROM app.month_periods WHERE month = $1::date",
      [month],
    );
    expect(rows).toEqual([
      { state: "abierto", changed_at: new Date("2026-12-02T09:00:00.000Z"), changed_by: otroId },
    ]);
  });

  it("la base de datos rechaza una clave que no es el primer día del mes", async () => {
    const userId = await nuevoUsuario();
    let codigo: string | undefined;

    try {
      await new PostgresPeriodRepository(app).setState({
        month: "4500-06-15",
        state: "cerrado",
        changedBy: userId,
        changedAt: new Date("2026-12-01T09:00:00.000Z"),
      });
    } catch (error) {
      codigo = (error as { code?: string }).code;
    }

    expect(codigo).toBe("23514");
  });
});
