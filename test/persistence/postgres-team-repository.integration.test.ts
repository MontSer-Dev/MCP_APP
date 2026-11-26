// Asociaciones contra PostgreSQL (Parte 10, migración 006). Comprueba que la base de datos impone las mismas
// reglas que el repositorio en memoria. El historial no se borra (trigger), así que cada prueba usa
// identificadores nuevos en vez de limpiar. Datos sintéticos.
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TeamRuleError } from "../../src/domain/team.ts";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { PostgresTeamRepository } from "../../src/persistence/postgres-team-repository.ts";
import { appPool, migratorPool } from "./test-database.ts";

const MIGRATIONS = fileURLToPath(new URL("../../migrations/app", import.meta.url));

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

// Crea usuarios nuevos (sin alias ni nombre) y devuelve sus ids.
async function newUsers(count: number): Promise<string[]> {
  const ids = Array.from({ length: count }, () => randomUUID());
  await migrator.query("INSERT INTO app.users (tecnico_id) SELECT unnest($1::uuid[])", [ids]);
  return ids;
}

describe("repositorio de asociaciones: PostgreSQL", () => {
  const alta = (
    repo: PostgresTeamRepository,
    technicianId: string,
    managerId: string,
    validFrom: string,
    createdBy: string,
  ) => repo.assign({ id: randomUUID(), technicianId, managerId, validFrom, createdBy });

  it("da de alta una asociación vigente y la lista por responsable", async () => {
    const [admin = "", resp = "", tec = ""] = await newUsers(3);
    const repo = new PostgresTeamRepository(app);

    const a = await alta(repo, tec, resp, "2026-01-01", admin);

    expect(a).toMatchObject({
      technicianId: tec,
      managerId: resp,
      validFrom: "2026-01-01",
      validTo: null,
    });
    expect(await repo.listByManager(resp)).toEqual([a]);
  });

  it("nadie se asocia consigo mismo", async () => {
    const [admin = "", tec = ""] = await newUsers(2);

    await expect(
      alta(new PostgresTeamRepository(app), tec, tec, "2026-01-01", admin),
    ).rejects.toMatchObject({
      code: "self-assignment",
    });
  });

  it("un técnico tiene como mucho un responsable por fecha", async () => {
    const [admin = "", r1 = "", r2 = "", tec = ""] = await newUsers(4);
    const repo = new PostgresTeamRepository(app);
    await alta(repo, tec, r1, "2026-01-01", admin);

    await expect(alta(repo, tec, r2, "2026-06-01", admin)).rejects.toMatchObject({
      code: "technician-has-manager",
    });
  });

  it("tras cerrar, el técnico pasa a otro responsable sin solape", async () => {
    const [admin = "", r1 = "", r2 = "", tec = ""] = await newUsers(4);
    const repo = new PostgresTeamRepository(app);
    const a = await alta(repo, tec, r1, "2026-01-01", admin);
    await repo.close(a.id, "2026-06-01");

    await expect(alta(repo, tec, r2, "2026-05-31", admin)).rejects.toMatchObject({
      code: "technician-has-manager",
    });
    expect((await alta(repo, tec, r2, "2026-06-01", admin)).managerId).toBe(r2);
    expect((await repo.listByManager(r1))[0]?.validTo).toBe("2026-06-01");
  });

  it("un responsable no puede estar a cargo de otro responsable en fechas solapadas", async () => {
    const [admin = "", r1 = "", r2 = "", tec = ""] = await newUsers(4);
    const repo = new PostgresTeamRepository(app);
    await alta(repo, tec, r1, "2026-01-01", admin);

    await expect(alta(repo, r1, r2, "2026-03-01", admin)).rejects.toMatchObject({
      code: "manager-is-technician",
    });
    await expect(alta(repo, r2, tec, "2026-03-01", admin)).rejects.toMatchObject({
      code: "manager-is-technician",
    });
  });

  it("cerrar exige validTo posterior a validFrom y solo puede hacerse una vez", async () => {
    const [admin = "", resp = "", tec = ""] = await newUsers(3);
    const repo = new PostgresTeamRepository(app);
    const a = await alta(repo, tec, resp, "2026-01-01", admin);

    await expect(repo.close(a.id, "2026-01-01")).rejects.toMatchObject({ code: "invalid-period" });
    await repo.close(a.id, "2026-06-01");
    await expect(repo.close(a.id, "2026-07-01")).rejects.toMatchObject({ code: "already-closed" });
  });

  it("cerrar una asociación inexistente falla con not-found", async () => {
    const error: unknown = await new PostgresTeamRepository(app)
      .close(randomUUID(), "2026-06-01")
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(TeamRuleError);
    expect(error).toMatchObject({ code: "not-found" });
  });

  it("la base de datos no permite borrar el historial", async () => {
    const [admin = "", resp = "", tec = ""] = await newUsers(3);
    const a = await alta(new PostgresTeamRepository(app), tec, resp, "2026-01-01", admin);

    // Primera defensa: el rol de la aplicación no tiene permiso de borrado (migraciones 004 y 005).
    await expect(
      app.query("DELETE FROM app.team_assignments WHERE id = $1", [a.id]),
    ).rejects.toThrow(/permission denied/);
    // Segunda defensa: ni siquiera el dueño del esquema puede borrar, por el trigger.
    await expect(
      migrator.query("DELETE FROM app.team_assignments WHERE id = $1", [a.id]),
    ).rejects.toThrow(/no se borra/);
  });
});
