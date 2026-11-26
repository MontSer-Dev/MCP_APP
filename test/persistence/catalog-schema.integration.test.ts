// Parte 11, T6: el esquema de los catálogos (migración 009) comprobado directamente en la base de datos, sin
// pasar por el adaptador: las reglas que NO dependen del código de la aplicación (S4, S5). La base de pruebas
// es compartida: todo lleva marca aleatoria, cada prueba usa filas propias y las filas del dueño se limpian al final.
import { randomInt, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { appPool, migratorPool } from "./test-database.ts";

const MIGRATIONS = fileURLToPath(new URL("../../migrations/app", import.meta.url));
const NOW = new Date("2026-12-02T08:30:00.000Z");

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

function mark(): string {
  const letters = "abcdefghjkmnpqrstuvwxyz";
  return Array.from({ length: 10 }, () => letters[randomInt(0, letters.length)]).join("");
}

// Lo que devuelve un error de PostgreSQL que nos importa: el código y, si lo hay, la restricción.
interface Failure {
  code?: string;
  constraint?: string;
  message?: string;
}

async function failureOf(query: Promise<unknown>): Promise<Failure | undefined> {
  return query.then(
    () => undefined,
    (error: unknown) => error as Failure,
  );
}

// Filas propias de cada prueba, creadas con el rol de la aplicación (INSERT) y anotadas para limpiarlas.
const created = {
  budgets: [] as string[],
  blocks: [] as string[],
  projects: [] as string[],
  subclients: [] as string[],
  clients: [] as string[],
};

async function addClient(name = `Cliente ${mark()}`): Promise<string> {
  const id = randomUUID();
  await app.query(
    `INSERT INTO app.clients (id, name, normalized_name, active, created_at, updated_at)
     VALUES ($1, $2, $3, true, $4, $4)`,
    [id, name, name.toLowerCase(), NOW],
  );
  created.clients.push(id);
  return id;
}

function insertSubclient(id: string, clientId: string, name: string): Promise<unknown> {
  return app.query(
    `INSERT INTO app.subclients (id, client_id, name, normalized_name, active, created_at, updated_at)
     VALUES ($1, $2, $3, $4, true, $5, $5)`,
    [id, clientId, name, name.toLowerCase(), NOW],
  );
}

function insertProject(id: string, name: string, clientId: string | null): Promise<unknown> {
  return app.query(
    `INSERT INTO app.projects (id, name, normalized_name, client_id, status, active, created_at, updated_at)
     VALUES ($1, $2, $3, $4, 'abierto', true, $5, $5)`,
    [id, name, name.toLowerCase(), clientId, NOW],
  );
}

function insertBlock(id: string, department: string, name: string): Promise<unknown> {
  return app.query(
    `INSERT INTO app.blocks (id, department, normalized_department, name, normalized_name, active, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, true, $6, $6)`,
    [id, department, department.toLowerCase(), name, name.toLowerCase(), NOW],
  );
}

function insertBudget(
  id: string,
  number: string,
  clientId: string,
  projectId: string | null,
): Promise<unknown> {
  return app.query(
    `INSERT INTO app.budgets (id, number, normalized_number, client_id, project_id, status, active, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, 'abierto', true, $6, $6)`,
    [id, number, number.toLowerCase(), clientId, projectId, NOW],
  );
}

async function addSubclient(clientId: string, name = `Sede ${mark()}`): Promise<string> {
  const id = randomUUID();
  await insertSubclient(id, clientId, name);
  created.subclients.push(id);
  return id;
}

async function addProject(clientId: string | null, name = `Proyecto ${mark()}`): Promise<string> {
  const id = randomUUID();
  await insertProject(id, name, clientId);
  created.projects.push(id);
  return id;
}

// Las filas de prueba se quitan con el dueño del esquema (la aplicación no puede borrar), en orden de claves ajenas.
afterAll(async () => {
  const migratorForCleanup = migratorPool();
  try {
    await migratorForCleanup.query("DELETE FROM app.budgets WHERE id = ANY($1::uuid[])", [
      created.budgets,
    ]);
    await migratorForCleanup.query("DELETE FROM app.blocks WHERE id = ANY($1::uuid[])", [
      created.blocks,
    ]);
    await migratorForCleanup.query("DELETE FROM app.projects WHERE id = ANY($1::uuid[])", [
      created.projects,
    ]);
    await migratorForCleanup.query("DELETE FROM app.subclients WHERE id = ANY($1::uuid[])", [
      created.subclients,
    ]);
    await migratorForCleanup.query("DELETE FROM app.clients WHERE id = ANY($1::uuid[])", [
      created.clients,
    ]);
  } finally {
    await migratorForCleanup.end();
  }
});

describe("esquema de catálogos: presupuestos y proyectos del mismo cliente", () => {
  it("un presupuesto con proyecto del mismo cliente se acepta", async () => {
    const clientId = await addClient();
    const projectId = await addProject(clientId);
    const id = randomUUID();
    created.budgets.push(id);

    const failure = await failureOf(insertBudget(id, `PRE-${mark()}`, clientId, projectId));

    expect(failure).toBeUndefined();
  });

  it("un presupuesto no se puede vincular a un proyecto de OTRO cliente (23503)", async () => {
    const clientId = await addClient();
    const otherClientId = await addClient();
    const projectId = await addProject(otherClientId);
    const id = randomUUID();
    created.budgets.push(id);

    const failure = await failureOf(insertBudget(id, `PRE-${mark()}`, clientId, projectId));

    expect(failure?.code).toBe("23503");
    expect(failure?.constraint).toBe("budgets_project_same_client_fkey");
  });

  it("un presupuesto no se puede vincular a un proyecto sin cliente (23503)", async () => {
    const clientId = await addClient();
    const projectId = await addProject(null);
    const id = randomUUID();
    created.budgets.push(id);

    const failure = await failureOf(insertBudget(id, `PRE-${mark()}`, clientId, projectId));

    expect(failure?.code).toBe("23503");
  });

  it("al editar un presupuesto, tampoco se puede pasar a un proyecto de otro cliente (23503)", async () => {
    const clientId = await addClient();
    const otherClientId = await addClient();
    const foreignProject = await addProject(otherClientId);
    const id = randomUUID();
    created.budgets.push(id);
    await insertBudget(id, `PRE-${mark()}`, clientId, null);

    const failure = await failureOf(
      app.query("UPDATE app.budgets SET project_id = $2 WHERE id = $1", [id, foreignProject]),
    );

    expect(failure?.code).toBe("23503");
  });
});

describe("esquema de catálogos: el cliente de un subcliente es permanente", () => {
  it("cambiar el cliente de un subcliente lo rechaza el trigger, y cambiar otra cosa sí se puede", async () => {
    const clientId = await addClient();
    const otherClientId = await addClient();
    const subclientId = await addSubclient(clientId);

    const moved = await failureOf(
      app.query("UPDATE app.subclients SET client_id = $2 WHERE id = $1", [
        subclientId,
        otherClientId,
      ]),
    );
    const renamed = await failureOf(
      app.query("UPDATE app.subclients SET active = false, updated_at = $2 WHERE id = $1", [
        subclientId,
        NOW,
      ]),
    );

    expect(moved?.code).toBe("P0001");
    expect(moved?.message).toContain("no se puede cambiar");
    expect(renamed).toBeUndefined();
    const { rows } = await app.query<{ client_id: string }>(
      "SELECT client_id FROM app.subclients WHERE id = $1",
      [subclientId],
    );
    expect(rows).toEqual([{ client_id: clientId }]);
  });
});

describe("esquema de catálogos: unicidad del nombre exacto en su ámbito", () => {
  it("el nombre exacto de un cliente es único en todo el catálogo", async () => {
    const name = `Cliente ${mark()}`;
    await addClient(name);

    const failure = await failureOf(addClient(name));

    expect(failure?.code).toBe("23505");
    expect(failure?.constraint).toBe("clients_name_key");
  });

  it("el nombre exacto de un proyecto es único en todo el catálogo, aunque sean de clientes distintos", async () => {
    const name = `Proyecto ${mark()}`;
    await addProject(await addClient(), name);

    const failure = await failureOf(addProject(await addClient(), name));

    expect(failure?.code).toBe("23505");
    expect(failure?.constraint).toBe("projects_name_key");
  });

  it("un subcliente repite nombre en otro cliente, pero no dentro del suyo", async () => {
    const name = `Sede ${mark()}`;
    const clientId = await addClient();
    await addSubclient(clientId, name);

    const otherClient = await failureOf(addSubclient(await addClient(), name));
    const sameClient = await failureOf(addSubclient(clientId, name));

    expect(otherClient).toBeUndefined();
    expect(sameClient?.code).toBe("23505");
    expect(sameClient?.constraint).toBe("subclients_client_name_key");
  });

  it("un bloque repite nombre en otro departamento, pero no dentro del suyo", async () => {
    const department = `Depto ${mark()}`;
    const name = `Bloque ${mark()}`;
    const first = randomUUID();
    created.blocks.push(first);
    await insertBlock(first, department, name);
    const second = randomUUID();
    const third = randomUUID();
    created.blocks.push(second, third);

    const otherDepartment = await failureOf(insertBlock(second, `Depto ${mark()}`, name));
    const sameDepartment = await failureOf(insertBlock(third, department, name));

    expect(otherDepartment).toBeUndefined();
    expect(sameDepartment?.code).toBe("23505");
    expect(sameDepartment?.constraint).toBe("blocks_department_name_key");
  });

  it("la forma normalizada NO es única a nivel de base de datos: el aviso de parecido lo decide el servicio", async () => {
    const token = mark();
    const first = await addClient(`Cliente ${token}`);
    const id = randomUUID();
    created.clients.push(id);

    // Mismo normalized_name, distinto nombre exacto: la base lo acepta.
    const failure = await failureOf(
      app.query(
        `INSERT INTO app.clients (id, name, normalized_name, active, created_at, updated_at)
         VALUES ($1, $2, $3, true, $4, $4)`,
        [id, `CLIENTE ${token}`, `cliente ${token}`, NOW],
      ),
    );

    expect(failure).toBeUndefined();
    const { rows } = await app.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM app.clients WHERE normalized_name = $1",
      [`cliente ${token}`],
    );
    expect(rows[0]?.n).toBe(2);
    expect(first).not.toBe(id);
  });
});

describe("esquema de catálogos: permisos del rol de la aplicación", () => {
  it("la aplicación puede insertar y actualizar en las cinco tablas", async () => {
    const clientId = await addClient();
    const subclientId = await addSubclient(clientId);
    const projectId = await addProject(clientId);
    const blockId = randomUUID();
    created.blocks.push(blockId);
    await insertBlock(blockId, `Depto ${mark()}`, `Bloque ${mark()}`);
    const budgetId = randomUUID();
    created.budgets.push(budgetId);
    await insertBudget(budgetId, `PRE-${mark()}`, clientId, projectId);

    const updates = await Promise.all([
      app.query("UPDATE app.clients SET active = false WHERE id = $1", [clientId]),
      app.query("UPDATE app.subclients SET active = false WHERE id = $1", [subclientId]),
      app.query("UPDATE app.projects SET status = 'cerrado' WHERE id = $1", [projectId]),
      app.query("UPDATE app.blocks SET active = false WHERE id = $1", [blockId]),
      app.query("UPDATE app.budgets SET deleted_at = $2 WHERE id = $1", [budgetId, NOW]),
    ]);

    expect(updates.map((r) => r.rowCount)).toEqual([1, 1, 1, 1, 1]);
  });

  it("la aplicación NO puede borrar de ninguna de las cinco tablas (42501), y las filas siguen ahí", async () => {
    const clientId = await addClient();
    const subclientId = await addSubclient(clientId);
    const projectId = await addProject(clientId);
    const blockId = randomUUID();
    created.blocks.push(blockId);
    await insertBlock(blockId, `Depto ${mark()}`, `Bloque ${mark()}`);
    const budgetId = randomUUID();
    created.budgets.push(budgetId);
    await insertBudget(budgetId, `PRE-${mark()}`, clientId, projectId);

    const failures = [
      await failureOf(app.query("DELETE FROM app.clients WHERE id = $1", [clientId])),
      await failureOf(app.query("DELETE FROM app.subclients WHERE id = $1", [subclientId])),
      await failureOf(app.query("DELETE FROM app.projects WHERE id = $1", [projectId])),
      await failureOf(app.query("DELETE FROM app.blocks WHERE id = $1", [blockId])),
      await failureOf(app.query("DELETE FROM app.budgets WHERE id = $1", [budgetId])),
    ];

    expect(failures.map((f) => f?.code)).toEqual(["42501", "42501", "42501", "42501", "42501"]);
    const { rows } = await app.query<{ n: number }>(
      "SELECT (SELECT count(*) FROM app.clients WHERE id = $1)::int + (SELECT count(*) FROM app.budgets WHERE id = $2)::int AS n",
      [clientId, budgetId],
    );
    expect(rows[0]?.n).toBe(2);
  });

  it("el dueño del esquema sí puede borrar sus propias filas de prueba", async () => {
    const clientId = await addClient();
    const owner = migratorPool();
    try {
      const result = await owner.query("DELETE FROM app.clients WHERE id = $1", [clientId]);

      expect(result.rowCount).toBe(1);
    } finally {
      await owner.end();
    }
  });
});

describe("esquema de catálogos: auditoría de cambios", () => {
  const insertAudit = (action: string, resourceType: string): Promise<unknown> =>
    app.query(
      `INSERT INTO app.audit_changes (occurred_at, actor, action, resource_type, resource)
       VALUES ($1, $2, $3, $4, $5)`,
      [NOW, randomUUID(), action, resourceType, randomUUID()],
    );

  it("acepta las acciones y los recursos de catálogo", async () => {
    const failures = [
      await failureOf(insertAudit("crear", "cliente")),
      await failureOf(insertAudit("editar", "subcliente")),
      await failureOf(insertAudit("desactivar", "proyecto")),
      await failureOf(insertAudit("reactivar", "bloque")),
      await failureOf(insertAudit("borrar", "presupuesto")),
    ];

    expect(failures).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  it("sigue aceptando las acciones y recursos anteriores a la Parte 11", async () => {
    expect(await failureOf(insertAudit("corregir", "tarea"))).toBeUndefined();
    expect(await failureOf(insertAudit("cerrar_mes", "periodo"))).toBeUndefined();
  });

  it("rechaza una acción o un recurso desconocidos (23514)", async () => {
    const unknownAction = await failureOf(insertAudit("inventada", "cliente"));
    const unknownResource = await failureOf(insertAudit("crear", "inventado"));

    expect(unknownAction?.code).toBe("23514");
    expect(unknownResource?.code).toBe("23514");
  });
});
