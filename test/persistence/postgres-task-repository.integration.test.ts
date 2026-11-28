// Batería de contrato contra PostgreSQL (prueba 8 del plan). El repositorio usa el rol de la aplicación
// (solo datos); el esquema lo crea la herramienta de migraciones con el rol de migraciones (ADR-002).
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ChangeEvent } from "../../src/domain/audit-changes.ts";
import {
  newBlock,
  newBudget,
  newClient,
  newProject,
  newSubclient,
} from "../../src/domain/catalog/entities.ts";
import type { Task } from "../../src/domain/task.ts";
import { PostgresCatalogRepository } from "../../src/persistence/postgres-catalog-repository.ts";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { PostgresTaskRepository } from "../../src/persistence/postgres-task-repository.ts";
import {
  CONTRACT_OWNERS,
  describeAuditedTaskContract,
  describeTaskRepositoryContract,
  describeTaskSummaryContract,
} from "./task-repository-contract.ts";
import { readAuditBy } from "./audit-changes-contract.ts";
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

describeTaskRepositoryContract("PostgreSQL", async () => {
  await migrator.query("DELETE FROM app.tasks WHERE owner_id = ANY($1::uuid[])", [CONTRACT_OWNERS]);
  return new PostgresTaskRepository(app);
});

// S9: el cambio de la tarea y su auditoría son una sola transacción. Un `resource` de más de 64 caracteres
// viola el CHECK de app.audit_changes y fuerza el fallo del segundo paso.
describeAuditedTaskContract("PostgreSQL", () =>
  Promise.resolve({
    repository: new PostgresTaskRepository(app),
    auditOf: (actor) => readAuditBy(app, actor),
    eventoQueFalla: (base) => ({ ...base, resource: "x".repeat(65) }),
  }),
);

// Parte 12 (S5, prueba 10): las columnas nuevas de app.tasks (migración 010). La base garantiza la coherencia
// aunque el dominio falle: un presupuesto de otro cliente no entra, ni un subcliente de otro cliente.
describe("PostgreSQL: tareas con vínculos del catálogo", () => {
  const OWNER = "5555aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  const NOW = new Date("2026-12-02T08:30:00.000Z");
  const evento = (resource: string): ChangeEvent => ({
    occurredAt: NOW,
    actor: OWNER,
    action: "crear",
    resourceType: "cliente",
    resource,
    before: null,
    after: null,
    reason: null,
    correlation: null,
  });
  const tarea = (cambios: Partial<Task> = {}): Task => ({
    id: randomUUID(),
    ownerId: OWNER,
    title: "Tarea con vínculos",
    description: null,
    priority: "media",
    status: "pendiente",
    dueDate: null,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...cambios,
  });

  async function catalogo() {
    const repo = new PostgresCatalogRepository(app);
    const marca = randomUUID().slice(0, 8);
    const a = newClient(randomUUID(), `Cliente A ${marca}`, NOW);
    const b = newClient(randomUUID(), `Cliente B ${marca}`, NOW);
    await repo.insertAudited("cliente", a, evento(a.id));
    await repo.insertAudited("cliente", b, evento(b.id));
    const subA = newSubclient(randomUUID(), a.id, `Sub A ${marca}`, NOW);
    const subB = newSubclient(randomUUID(), b.id, `Sub B ${marca}`, NOW);
    await repo.insertAudited("subcliente", subA, evento(subA.id));
    await repo.insertAudited("subcliente", subB, evento(subB.id));
    const presA = newBudget(randomUUID(), `PA-${marca}`, a.id, null, NOW);
    const presB = newBudget(randomUUID(), `PB-${marca}`, b.id, null, NOW);
    await repo.insertBudgetAudited(presA, evento(presA.id));
    await repo.insertBudgetAudited(presB, evento(presB.id));
    const proyecto = newProject(randomUUID(), `Proyecto ${marca}`, null, NOW);
    await repo.insertAudited("proyecto", proyecto, evento(proyecto.id));
    const bloque = newBlock(randomUUID(), "Taller", `Bloque ${marca}`, NOW);
    await repo.insertAudited("bloque", bloque, evento(bloque.id));
    return { a, b, subA, subB, presA, presB, proyecto, bloque };
  }

  afterAll(async () => {
    await migrator.query("DELETE FROM app.tasks WHERE owner_id = $1", [OWNER]);
  });

  it("guarda y devuelve los cinco vínculos (insert, búsqueda por id, lista y por conjunto visible)", async () => {
    const c = await catalogo();
    const repo = new PostgresTaskRepository(app);
    const t = tarea({
      clientId: c.a.id,
      subclientId: c.subA.id,
      budgetId: c.presA.id,
      projectId: c.proyecto.id,
      blockId: c.bloque.id,
    });

    await repo.insert(t);

    expect(await repo.findActiveById(t.id, OWNER)).toEqual(t);
    const lista = await repo.findActiveByOwner(OWNER, {}, 100);
    expect(lista.tasks.find((x) => x.id === t.id)).toEqual(t);
    const visible = await repo.findActiveVisibleById(t.id, { kind: "all" });
    expect(visible).toEqual(t);
    // Ventana solo de este propietario: con «todos» el resultado depende de cuántas filas dejen otras pruebas
    // en la base compartida (la lista se corta por orden de creación).
    const visibles = await repo.findActiveVisible(
      { kind: "windows", windows: [{ ownerId: OWNER, from: null, to: null }] },
      {},
      1000,
    );
    expect(visibles.tasks.find((x) => x.id === t.id)).toEqual(t);
  });

  it("insertWithinLimit y update guardan, cambian y vacían los vínculos", async () => {
    const c = await catalogo();
    const repo = new PostgresTaskRepository(app);
    const t = tarea({ clientId: c.a.id, budgetId: c.presA.id });
    expect(await repo.insertWithinLimit(t, 500)).toBe(true);
    expect(await repo.findActiveById(t.id, OWNER)).toEqual(t);

    const cambiada = tarea({ ...t, clientId: c.b.id, budgetId: c.presB.id, blockId: c.bloque.id });
    expect(await repo.update(cambiada)).toBe(true);
    expect(await repo.findActiveById(t.id, OWNER)).toEqual(cambiada);

    const sinVinculos = tarea({ id: t.id });
    expect(await repo.update(sinVinculos)).toBe(true);
    expect(await repo.findActiveById(t.id, OWNER)).toEqual(sinVinculos);
  });

  it("una tarea sin vínculos sigue guardándose y leyéndose igual que antes (comportamiento previo)", async () => {
    const repo = new PostgresTaskRepository(app);
    const t = tarea();

    await repo.insert(t);

    const leida = await repo.findActiveById(t.id, OWNER);
    expect(leida).toEqual(t);
    expect(leida).not.toHaveProperty("clientId", expect.anything());
  });

  it("updateAudited guarda los vínculos y su auditoría en la misma transacción", async () => {
    const c = await catalogo();
    const repo = new PostgresTaskRepository(app);
    const t = tarea();
    await repo.insert(t);
    const nueva = { ...t, clientId: c.a.id };

    const aplicado = await repo.updateAudited(nueva, {
      ...evento(t.id),
      action: "corregir",
      resourceType: "tarea",
      before: { clientId: null },
      after: { clientId: c.a.id },
    });

    expect(aplicado).toBe(true);
    expect(await repo.findActiveById(t.id, OWNER)).toEqual(nueva);
  });

  it("la base rechaza un presupuesto de otro cliente (prueba 10)", async () => {
    const c = await catalogo();
    const repo = new PostgresTaskRepository(app);

    await expect(repo.insert(tarea({ clientId: c.a.id, budgetId: c.presB.id }))).rejects.toThrow();
  });

  it("la base rechaza un subcliente de otro cliente y vínculos sin cliente", async () => {
    const c = await catalogo();
    const repo = new PostgresTaskRepository(app);

    await expect(
      repo.insert(tarea({ clientId: c.a.id, subclientId: c.subB.id })),
    ).rejects.toThrow();
    await expect(repo.insert(tarea({ subclientId: c.subA.id }))).rejects.toThrow();
    await expect(repo.insert(tarea({ budgetId: c.presA.id }))).rejects.toThrow();
  });
});

// Cierre de la Parte 13: el resumen por cliente. Los dos clientes se crean una sola vez (la tarea los referencia por
// clave foránea) para dejar el mínimo de filas en la base compartida.
let clientesDelResumen: Promise<readonly [string, string]> | undefined;
describeTaskSummaryContract(
  "PostgreSQL",
  async () => {
    await migrator.query("DELETE FROM app.tasks WHERE owner_id = ANY($1::uuid[])", [
      CONTRACT_OWNERS,
    ]);
    return new PostgresTaskRepository(app);
  },
  () => {
    clientesDelResumen ??= crearClientesDelResumen();
    return clientesDelResumen;
  },
);

async function crearClientesDelResumen(): Promise<readonly [string, string]> {
  {
    const catalogo = new PostgresCatalogRepository(app);
    const ahora = new Date("2026-12-02T08:30:00.000Z");
    const marca = randomUUID().slice(0, 8);
    const ids: string[] = [];
    for (const letra of ["A", "B"]) {
      const cliente = newClient(randomUUID(), `Resumen ${letra} ${marca}`, ahora);
      await catalogo.insertAudited("cliente", cliente, {
        occurredAt: ahora,
        actor: CONTRACT_OWNERS[0] ?? "",
        action: "crear",
        resourceType: "cliente",
        resource: cliente.id,
        before: null,
        after: null,
        reason: null,
        correlation: null,
      });
      ids.push(cliente.id);
    }
    return [ids[0] ?? "", ids[1] ?? ""] as const;
  }
}
