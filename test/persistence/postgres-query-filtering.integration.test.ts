// POL-005, «Filtrado en persistencia»: «Inspección de consultas al repositorio» — «No cargar todas las
// filas para filtrar». Se registran las consultas que envía el repositorio PostgreSQL y las filas que
// devuelve la base de datos.
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Task } from "../../src/domain/task.ts";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { PostgresTaskRepository } from "../../src/persistence/postgres-task-repository.ts";
import { appPool, migratorPool } from "./test-database.ts";

const MIGRATIONS = fileURLToPath(new URL("../../migrations/app", import.meta.url));
// Propietarios propios de este fichero: no coinciden con los de la batería de contrato.
const PEPE = "5555aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const LUIS = "6666aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

interface Registro {
  readonly text: string;
  readonly rowsReturned: number;
}

let app: pg.Pool;
let migrator: pg.Pool;
let registro: Registro[];

// Envuelve el pool real: deja pasar cada consulta y anota su texto y cuántas filas devolvió.
function poolQueRegistra(real: pg.Pool): Pick<pg.Pool, "query" | "connect"> {
  return {
    connect: (() => real.connect()) as pg.Pool["connect"],
    query: (async (text: string, values?: unknown[]) => {
      const result = await real.query(text, values);
      registro.push({ text, rowsReturned: result.rows.length });
      return result;
    }) as pg.Pool["query"],
  };
}

function tarea(n: number, ownerId = PEPE): Task {
  const fecha = new Date(Date.UTC(2026, 10, 21, 10, 0, n));
  return {
    id: `5f8b5a2e-6c1d-4e9a-8b7f-${n.toString(16).padStart(12, "0")}`,
    ownerId,
    title: `Tarea ${String(n)}`,
    description: null,
    priority: n % 2 === 0 ? "alta" : "baja",
    status: "pendiente",
    dueDate: null,
    createdAt: fecha,
    updatedAt: fecha,
    deletedAt: null,
  };
}

beforeAll(async () => {
  app = appPool();
  migrator = migratorPool();
  await runMigrations(migrator, MIGRATIONS, "app");
});

afterAll(async () => {
  await app.end();
  await migrator.end();
});

beforeEach(async () => {
  await migrator.query("DELETE FROM app.tasks WHERE owner_id = ANY($1::uuid[])", [[PEPE, LUIS]]);
  const sinRegistro = new PostgresTaskRepository(app);
  for (let n = 1; n <= 30; n++) await sinRegistro.insert(tarea(n));
  for (let n = 31; n <= 60; n++) await sinRegistro.insert(tarea(n, LUIS));
  registro = [];
});

describe("POL-005: el repositorio PostgreSQL filtra en la consulta", () => {
  it("toda lectura y escritura filtra por propietario y por tareas activas en el WHERE", async () => {
    const repo = new PostgresTaskRepository(poolQueRegistra(app));
    const una = tarea(1);

    await repo.findActiveById(una.id, PEPE);
    await repo.countActiveByOwner(PEPE);
    await repo.findActiveByOwner(PEPE, { priority: "alta" }, 5);
    await repo.update({ ...una, status: "completada" });

    expect(registro).toHaveLength(4);
    for (const { text } of registro) {
      expect(text).toMatch(/WHERE[\s\S]*owner_id = \$\d/);
      expect(text).toMatch(/deleted_at IS NULL/);
    }
  });

  it("la base de datos nunca devuelve más filas que la página pedida", async () => {
    const repo = new PostgresTaskRepository(poolQueRegistra(app));

    const pagina = await repo.findActiveByOwner(PEPE, {}, 5);

    expect(pagina.tasks).toHaveLength(5);
    expect(pagina.total).toBe(30);
    expect(registro.map((r) => r.rowsReturned)).toEqual([5]);
  });
});
