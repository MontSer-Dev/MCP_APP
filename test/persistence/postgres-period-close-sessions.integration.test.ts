// Parte 12, B2: cerrar un mes cierra, EN LA MISMA TRANSACCIÓN, las sesiones abiertas que empezaron en él (mes de
// Madrid) con el rol de la aplicación contra la base de pruebas COMPARTIDA. Cada prueba usa un año propio al azar
// y usuarios propios: ningún dato se mezcla con el de otros ficheros y al terminar se limpian las filas creadas.
import { randomInt, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ChangeEvent } from "../../src/domain/audit-changes.ts";
import { createPeriodService } from "../../src/domain/period-service.ts";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { PostgresPeriodRepository } from "../../src/persistence/postgres-period-repository.ts";
import { PostgresTaskRepository } from "../../src/persistence/postgres-task-repository.ts";
import { authorize } from "../../src/security/authorization.ts";
import { readAuditBy } from "./audit-changes-contract.ts";
import { appPool, migratorPool } from "./test-database.ts";

const MIGRATIONS = fileURLToPath(new URL("../../migrations/app", import.meta.url));

let migrator: pg.Pool;
let app: pg.Pool;
const owners: string[] = [];
const months: string[] = [];

beforeAll(async () => {
  migrator = migratorPool();
  app = appPool();
  await runMigrations(migrator, MIGRATIONS, "app");
});

afterAll(async () => {
  await migrator.query("DELETE FROM app.work_sessions WHERE owner_id = ANY($1::uuid[])", [owners]);
  await migrator.query("DELETE FROM app.tasks WHERE owner_id = ANY($1::uuid[])", [owners]);
  await migrator.query("DELETE FROM app.month_periods WHERE month = ANY($1::date[])", [months]);
  await app.end();
  await migrator.end();
});

// Un año lejano al azar y junio (Madrid siempre en UTC+2): el mes es propio de cada prueba. Los años no se repiten
// dentro del fichero: con dos pruebas en el mismo año, la primera dejaba el mes cerrado y la segunda fallaba (1 de
// cada ~300 por pareja; visto una vez en la suite completa).
const usedYears = new Set<number>();
function mesPropio(): { year: number; key: string } {
  let year = randomInt(2100, 2400);
  while (usedYears.has(year)) year = randomInt(2100, 2400);
  usedYears.add(year);
  const key = `${String(year)}-06-01`;
  months.push(key);
  return { year, key };
}

const utc = (year: number, mo: number, d: number, h = 0, mi = 0): Date =>
  new Date(Date.UTC(year, mo - 1, d, h, mi));

// changed_by referencia a app.users: se da de alta un usuario sintético con un alias propio.
async function nuevoAdmin(): Promise<{ id: string; role: "administracion" }> {
  const id = randomUUID();
  await app.query("INSERT INTO app.users (tecnico_id, alias) VALUES ($1, $2)", [
    id,
    `TEC-${String(randomInt(1_000_000, 100_000_000))}`,
  ]);
  return { id, role: "administracion" };
}

async function abrirSesion(start: Date, end: Date | null = null) {
  const ownerId = randomUUID();
  owners.push(ownerId);
  const taskId = randomUUID();
  await new PostgresTaskRepository(app).insert({
    id: taskId,
    ownerId,
    title: "Tarea sintética",
    description: null,
    priority: "media",
    status: "pendiente",
    dueDate: null,
    createdAt: start,
    updatedAt: start,
    deletedAt: null,
  });
  const id = randomUUID();
  await app.query(
    `INSERT INTO app.work_sessions (id, task_id, owner_id, started_at, ended_at, created_at, updated_at, deleted_at)
     VALUES ($1, $2, $3, $4, $5, $4, $4, NULL)`,
    [id, taskId, ownerId, start, end],
  );
  return { id, ownerId };
}

async function finDe(id: string): Promise<Date | null> {
  const { rows } = await app.query<{ ended_at: Date | null }>(
    "SELECT ended_at FROM app.work_sessions WHERE id = $1",
    [id],
  );
  return rows[0]?.ended_at ?? null;
}

describe("cierre de mes con sesiones abiertas en PostgreSQL", () => {
  it("cierra las sesiones que empezaron en el mes a las 00:00 del día 1 de Madrid, no toca las del mes siguiente y audita cada una", async () => {
    const { year, key } = mesPropio();
    const admin = await nuevoAdmin();
    const dentro = await abrirSesion(utc(year, 6, 30, 15)); // 17:00 en Madrid
    const alPrincipio = await abrirSesion(utc(year, 5, 31, 22)); // 00:00 del 1 de junio en Madrid
    const antes = await abrirSesion(utc(year, 5, 31, 21, 59)); // 23:59 del 31 de mayo en Madrid
    const despues = await abrirSesion(utc(year, 6, 30, 22)); // 00:00 del 1 de julio en Madrid
    const ahora = utc(year, 7, 3, 9);
    const service = createPeriodService({
      authorizer: authorize,
      repository: new PostgresPeriodRepository(app),
      now: () => ahora,
    });

    const result = await service.closeMonth(admin, key);

    expect(result).toEqual({ closedSessions: 2 });
    expect((await finDe(dentro.id))?.toISOString()).toBe(utc(year, 6, 30, 22).toISOString());
    expect((await finDe(alPrincipio.id))?.toISOString()).toBe(utc(year, 6, 30, 22).toISOString());
    expect(await finDe(antes.id)).toBeNull();
    expect(await finDe(despues.id)).toBeNull();
    const eventos = await readAuditBy(app, admin.id);
    expect(eventos.map((e) => [e.action, e.resourceType]).sort()).toEqual([
      ["cerrar_mes", "periodo"],
      ["corregir", "sesion"],
      ["corregir", "sesion"],
    ]);
    const deSesion = eventos.find((e) => e.resource === dentro.id);
    expect(deSesion).toMatchObject({
      before: { endedAt: null },
      after: { endedAt: utc(year, 6, 30, 22).toISOString(), cierreDeMes: key },
    });
  });

  it("si el cierre es antes de que acabe el mes, el fin es el instante del cierre", async () => {
    const { year, key } = mesPropio();
    const admin = await nuevoAdmin();
    const s = await abrirSesion(utc(year, 6, 15, 8));
    const ahora = utc(year, 6, 15, 12);
    await createPeriodService({
      authorizer: authorize,
      repository: new PostgresPeriodRepository(app),
      now: () => ahora,
    }).closeMonth(admin, key);
    expect((await finDe(s.id))?.toISOString()).toBe(ahora.toISOString());
  });

  it("es atómico: si falla la auditoría de una sesión, ni el mes queda cerrado ni se cierra ninguna sesión", async () => {
    const { year, key } = mesPropio();
    const admin = await nuevoAdmin();
    const a = await abrirSesion(utc(year, 6, 10, 8));
    const b = await abrirSesion(utc(year, 6, 20, 8));
    const repository = new PostgresPeriodRepository(app);
    const base: ChangeEvent = {
      occurredAt: utc(year, 7, 3, 9),
      actor: admin.id,
      action: "cerrar_mes",
      resourceType: "periodo",
      resource: key,
      before: { state: "abierto" },
      after: { state: "cerrado" },
      reason: null,
      correlation: null,
    };

    await expect(
      repository.closeMonthAudited(
        { month: key, state: "cerrado", changedBy: admin.id, changedAt: utc(year, 7, 3, 9) },
        base,
        {
          startsFrom: utc(year, 5, 31, 22),
          startsBefore: utc(year, 6, 30, 22),
          endedAt: utc(year, 6, 30, 22),
          // El CHECK de app.audit_changes limita `resource` a 64 caracteres: el INSERT falla.
          eventFor: () => ({ ...base, resourceType: "sesion", resource: "x".repeat(65) }),
        },
      ),
    ).rejects.toThrow();

    expect(await repository.getState(key)).toBe("abierto");
    expect(await finDe(a.id)).toBeNull();
    expect(await finDe(b.id)).toBeNull();
    expect(await readAuditBy(app, admin.id)).toEqual([]);
  });

  it("cerrar un mes sin sesiones abiertas no cambia nada y devuelve 0", async () => {
    const { year, key } = mesPropio();
    const admin = await nuevoAdmin();
    const cerrada = await abrirSesion(utc(year, 6, 10, 8), utc(year, 6, 10, 9));
    const result = await createPeriodService({
      authorizer: authorize,
      repository: new PostgresPeriodRepository(app),
      now: () => utc(year, 7, 3, 9),
    }).closeMonth(admin, key);
    expect(result).toEqual({ closedSessions: 0 });
    expect((await finDe(cerrada.id))?.toISOString()).toBe(utc(year, 6, 10, 9).toISOString());
  });

  it("reabrir el mes no reabre las sesiones cerradas", async () => {
    const { year, key } = mesPropio();
    const admin = await nuevoAdmin();
    const s = await abrirSesion(utc(year, 6, 30, 15));
    const service = createPeriodService({
      authorizer: authorize,
      repository: new PostgresPeriodRepository(app),
      now: () => utc(year, 7, 3, 9),
    });
    await service.closeMonth(admin, key);
    await service.reopenMonth(admin, key);
    expect((await finDe(s.id))?.toISOString()).toBe(utc(year, 6, 30, 22).toISOString());
  });
});
