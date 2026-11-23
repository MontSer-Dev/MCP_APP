// Parte 6, C9 (decisión de L17): adaptador PostgreSQL de la auditoría, probado contra la base de pruebas
// como el repositorio de la Parte 3. La tabla es de solo inserción: nadie (ni la aplicación ni el dueño del
// esquema) puede modificar ni borrar entradas, salvo la purga por fecha de corte en el pasado (controles de
// retención del refuerzo V4; el plazo se fija en la Parte 10, política de retención).
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuditEvent } from "../../src/domain/audit-log.ts";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { PostgresAuditLog } from "../../src/persistence/postgres-audit-log.ts";
import { appPool, migratorPool } from "./test-database.ts";

const MIGRATIONS = fileURLToPath(new URL("../../migrations/app", import.meta.url));

let migrator: pg.Pool;
let app: pg.Pool;
let audit: PostgresAuditLog;
let auditDueno: PostgresAuditLog;

beforeAll(async () => {
  migrator = migratorPool();
  app = appPool();
  await runMigrations(migrator, MIGRATIONS, "app");
  audit = new PostgresAuditLog(app);
  // Parte 8, A4: la purga (retención) la hace el dueño del esquema; la aplicación no puede.
  auditDueno = new PostgresAuditLog(migrator);
});

afterAll(async () => {
  await app.end();
  await migrator.end();
});

// Cada prueba usa su propio usuario: las entradas no se pueden borrar entre pruebas.
function evento(subject: string, extra: Partial<AuditEvent> = {}): AuditEvent {
  return {
    occurredAt: new Date("2026-11-22T10:00:00.000Z"),
    subject,
    action: "crear",
    tool: "crear_tarea",
    resource: randomUUID(),
    result: "correcto",
    code: null,
    correlation: null,
    ...extra,
  };
}

async function entradasDe(subject: string) {
  const { rows } = await app.query<{
    occurred_at: Date;
    subject: string | null;
    action: string;
    tool: string;
    resource: string | null;
    result: string;
    code: string | null;
    correlation: string | null;
  }>(
    "SELECT occurred_at, subject, action, tool, resource, result, code, correlation FROM app.audit_events WHERE subject = $1 ORDER BY id",
    [subject],
  );
  return rows;
}

async function codigoDeError(promesa: Promise<unknown>): Promise<string | undefined> {
  try {
    await promesa;
    return undefined;
  } catch (error) {
    return (error as { code?: string }).code ?? "sin-codigo";
  }
}

describe("auditoría en PostgreSQL", () => {
  it("guarda la entrada con todos sus campos", async () => {
    const subject = randomUUID();
    const correlation = randomUUID();
    const entrada = evento(subject, { result: "error", code: "error_interno", correlation });

    await audit.record(entrada);

    expect(await entradasDe(subject)).toEqual([
      {
        occurred_at: entrada.occurredAt,
        subject,
        action: "crear",
        tool: "crear_tarea",
        resource: entrada.resource,
        result: "error",
        code: "error_interno",
        correlation,
      },
    ]);
  });

  it("admite una entrada sin usuario ni recurso (error antes de conocerlos)", async () => {
    const correlation = randomUUID();

    await audit.record({ ...evento(randomUUID()), subject: null, resource: null, correlation });

    const { rows } = await app.query("SELECT 1 FROM app.audit_events WHERE correlation = $1", [
      correlation,
    ]);
    expect(rows).toHaveLength(1);
  });

  it.each([
    ["una acción desconocida", { action: "leer" }],
    ["un resultado desconocido", { result: "quizá" }],
  ])("la base de datos rechaza %s", async (_caso, extra) => {
    const subject = randomUUID();

    const codigo = await codigoDeError(
      audit.record(evento(subject, extra as unknown as Partial<AuditEvent>)),
    );

    expect(codigo).toBe("23514");
    expect(await entradasDe(subject)).toEqual([]);
  });

  it.each([
    ["la aplicación", () => app],
    ["el dueño del esquema", () => migrator],
  ])("%s no puede modificar ni borrar una entrada", async (_rol, pool) => {
    const subject = randomUUID();
    await audit.record(evento(subject));

    const alModificar = await codigoDeError(
      pool().query("UPDATE app.audit_events SET result = 'denegado' WHERE subject = $1", [subject]),
    );
    const alBorrar = await codigoDeError(
      pool().query("DELETE FROM app.audit_events WHERE subject = $1", [subject]),
    );

    expect(alModificar).toBeDefined();
    expect(alBorrar).toBeDefined();
    expect(await entradasDe(subject)).toHaveLength(1);
  });

  it("la purga borra solo las entradas anteriores a la fecha de corte", async () => {
    const subject = randomUUID();
    await audit.record(evento(subject, { occurredAt: new Date("2020-01-01T00:00:00.000Z") }));
    await audit.record(evento(subject, { occurredAt: new Date("2026-11-22T10:00:00.000Z") }));

    await auditDueno.purgeBefore(new Date("2021-01-01T00:00:00.000Z"));

    const quedan = await entradasDe(subject);
    expect(quedan.map((fila) => fila.occurred_at.toISOString())).toEqual([
      "2026-11-22T10:00:00.000Z",
    ]);
  });

  it("la purga no acepta una fecha de corte en el futuro", async () => {
    const subject = randomUUID();
    await audit.record(evento(subject));

    const codigo = await codigoDeError(auditDueno.purgeBefore(new Date(Date.now() + 60_000)));

    expect(codigo).toBeDefined();
    expect(await entradasDe(subject)).toHaveLength(1);
  });

  // Parte 8, A4 (aviso A2 de la Parte 6): el rol de la aplicación no tiene permiso para borrar entradas ni
  // para ejecutar la purga. Antes solo lo frenaba el trigger, que la purga o set_config podían saltar.
  it("la aplicación no tiene permiso para borrar entradas ni para purgar", async () => {
    const subject = randomUUID();
    await audit.record(evento(subject, { occurredAt: new Date("2020-01-01T00:00:00.000Z") }));

    const alBorrar = await codigoDeError(
      app.query("DELETE FROM app.audit_events WHERE subject = $1", [subject]),
    );
    const alPurgar = await codigoDeError(audit.purgeBefore(new Date("2021-01-01T00:00:00.000Z")));

    expect(alBorrar).toBe("42501");
    expect(alPurgar).toBe("42501");
    expect(await entradasDe(subject)).toHaveLength(1);
  });
});
