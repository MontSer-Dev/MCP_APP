// Altas de asociaciones simultáneas contra PostgreSQL (Parte 10, aviso A2 del verificador independiente).
// El trigger de app.team_assignments serializa las altas para que la comprobación de solapes sea fiable. Si
// lo hace con un bloqueo de tabla que choca con el que ya tiene cada alta, dos altas a la vez se esperan
// entre sí (deadlock, 40P01) y PostgreSQL cancela una. Aquí se exige lo contrario: las altas independientes
// terminan todas, y las que compiten por el mismo técnico dejan pasar exactamente una. Datos sintéticos; el
// historial no se borra, así que cada prueba usa identificadores nuevos.
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { PostgresTeamRepository } from "../../src/persistence/postgres-team-repository.ts";
import { appPool, migratorPool } from "./test-database.ts";

const MIGRATIONS = fileURLToPath(new URL("../../migrations/app", import.meta.url));
const SIMULTANEAS = 8;

let app: pg.Pool;
let migrator: pg.Pool;

beforeAll(async () => {
  app = appPool(SIMULTANEAS * 2 + 2);
  migrator = migratorPool();
  await runMigrations(migrator, MIGRATIONS, "app");
});

afterAll(async () => {
  await app.end();
  await migrator.end();
});

// Crea usuarios nuevos (sin alias ni nombre) y devuelve sus ids.
async function newUsers(count: number): Promise<string[]> {
  const ids = Array.from({ length: count }, () => randomUUID());
  await migrator.query("INSERT INTO app.users (tecnico_id) SELECT unnest($1::uuid[])", [ids]);
  return ids;
}

const alta = (technicianId: string, managerId: string, createdBy: string) =>
  new PostgresTeamRepository(app).assign({
    id: randomUUID(),
    technicianId,
    managerId,
    validFrom: "2026-01-01",
    createdBy,
  });

describe("altas de asociaciones simultáneas: PostgreSQL", () => {
  it("las altas independientes terminan todas, sin bloquearse entre sí", async () => {
    const [admin = "", ...resto] = await newUsers(1 + SIMULTANEAS * 2);
    const parejas = Array.from({ length: SIMULTANEAS }, (_, i) => [
      resto[i * 2] ?? "",
      resto[i * 2 + 1] ?? "",
    ]);

    const resultados = await Promise.allSettled(
      parejas.map(([tecnico = "", responsable = ""]) => alta(tecnico, responsable, admin)),
    );

    expect(resultados.filter((r) => r.status === "rejected")).toEqual([]);
  });

  it("dos altas a la vez para el mismo técnico dejan pasar exactamente una", async () => {
    const [admin = "", tecnico = "", respA = "", respB = ""] = await newUsers(4);

    const resultados = await Promise.allSettled([
      alta(tecnico, respA, admin),
      alta(tecnico, respB, admin),
    ]);

    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rechazadas = resultados.filter((r) => r.status === "rejected");
    expect(rechazadas).toHaveLength(1);
    expect(rechazadas[0]).toMatchObject({ reason: { code: "technician-has-manager" } });
  });
});
