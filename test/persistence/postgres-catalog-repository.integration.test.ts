// Parte 11, T6: repositorio de catálogos en PostgreSQL (migración 009), con el rol de la aplicación contra la
// base de pruebas COMPARTIDA con otros ficheros: todo lleva marca aleatoria y ningún test supone tablas vacías.
// Cumple el mismo contrato que la versión en memoria y, además, las pruebas propias del adaptador (S4, S9).
import { randomInt, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  ChangeAction,
  ChangeEvent,
  ChangeResourceType,
} from "../../src/domain/audit-changes.ts";
import {
  newBlock,
  newBudget,
  newClient,
  newProject,
  newSubclient,
} from "../../src/domain/catalog/entities.ts";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { PostgresCatalogRepository } from "../../src/persistence/postgres-catalog-repository.ts";
import { readAuditBy } from "./audit-changes-contract.ts";
import { catalogRepositoryContract } from "./catalog-repository-contract.ts";
import { appPool, migratorPool } from "./test-database.ts";

const MIGRATIONS = fileURLToPath(new URL("../../migrations/app", import.meta.url));
const NOW = new Date("2026-12-02T08:30:00.000Z");
const LATER = new Date("2026-12-03T09:15:00.000Z");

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

// Marca solo de letras: nombres propios de cada prueba y nada que parezca un dato real.
function mark(): string {
  const letters = "abcdefghjkmnpqrstuvwxyz";
  return Array.from({ length: 10 }, () => letters[randomInt(0, letters.length)]).join("");
}

function eventOf(
  actor: string,
  action: ChangeAction,
  resourceType: ChangeResourceType,
  resource: string,
  overrides: Partial<ChangeEvent> = {},
): ChangeEvent {
  return {
    occurredAt: NOW,
    actor,
    action,
    resourceType,
    resource,
    before: action === "crear" ? null : { name: "antes" },
    after: { name: "despues" },
    reason: null,
    correlation: null,
    ...overrides,
  };
}

// Un `resource` de más de 64 caracteres viola el CHECK de app.audit_changes: el segundo paso de la transacción
// falla y el primero debe deshacerse.
const failing = (event: ChangeEvent): ChangeEvent => ({ ...event, resource: "x".repeat(65) });

// El actor de la auditoría no tiene clave ajena: basta un UUID propio de la prueba.
catalogRepositoryContract(() =>
  Promise.resolve({
    repository: new PostgresCatalogRepository(app),
    userId: randomUUID(),
    auditOf: (actor) => readAuditBy(app, actor),
    eventoQueFalla: failing,
  }),
);

describe("repositorio de catálogos en PostgreSQL: auditoría en la misma transacción", () => {
  it("si la auditoría falla al crear cada tipo de catálogo, ninguna fila queda guardada", async () => {
    const repository = new PostgresCatalogRepository(app);
    const actor = randomUUID();
    const client = newClient(randomUUID(), `Cliente ${mark()}`, NOW);
    const okClient = eventOf(actor, "crear", "cliente", client.id);
    await repository.insertAudited("cliente", client, okClient);
    const subclient = newSubclient(randomUUID(), client.id, `Sede ${mark()}`, NOW);
    const project = newProject(randomUUID(), `Proyecto ${mark()}`, client.id, NOW);
    const block = newBlock(randomUUID(), `Depto ${mark()}`, `Bloque ${mark()}`, NOW);

    await expect(
      repository.insertAudited(
        "subcliente",
        subclient,
        failing(eventOf(actor, "crear", "subcliente", subclient.id)),
      ),
    ).rejects.toThrow();
    await expect(
      repository.insertAudited(
        "proyecto",
        project,
        failing(eventOf(actor, "crear", "proyecto", project.id)),
      ),
    ).rejects.toThrow();
    await expect(
      repository.insertAudited(
        "bloque",
        block,
        failing(eventOf(actor, "crear", "bloque", block.id)),
      ),
    ).rejects.toThrow();

    expect(await repository.find("subcliente", subclient.id)).toBeNull();
    expect(await repository.find("proyecto", project.id)).toBeNull();
    expect(await repository.find("bloque", block.id)).toBeNull();
    expect(await readAuditBy(app, actor)).toEqual([okClient]);
  });

  it("si la auditoría falla al editar un presupuesto o al borrarlo, el presupuesto queda como estaba", async () => {
    const repository = new PostgresCatalogRepository(app);
    const actor = randomUUID();
    const client = newClient(randomUUID(), `Cliente ${mark()}`, NOW);
    await repository.insertAudited(
      "cliente",
      client,
      eventOf(actor, "crear", "cliente", client.id),
    );
    const budget = newBudget(randomUUID(), `PRE-${mark()}`, client.id, null, NOW);
    await repository.insertBudgetAudited(budget, eventOf(actor, "crear", "presupuesto", budget.id));
    const entries = (await readAuditBy(app, actor)).length;

    await expect(
      repository.updateBudgetAudited(
        { ...budget, status: "cerrado", updatedAt: LATER },
        failing(eventOf(actor, "editar", "presupuesto", budget.id)),
      ),
    ).rejects.toThrow();
    await expect(
      repository.deleteBudgetAudited(
        budget.id,
        failing(eventOf(actor, "borrar", "presupuesto", budget.id)),
      ),
    ).rejects.toThrow();

    expect(await repository.findBudget(budget.id)).toEqual(budget);
    expect(await readAuditBy(app, actor)).toHaveLength(entries);
  });

  it("un resultado duplicado, o de no encontrado, no deja entrada de auditoría en ningún tipo", async () => {
    const repository = new PostgresCatalogRepository(app);
    const actor = randomUUID();
    const client = newClient(randomUUID(), `Cliente ${mark()}`, NOW);
    await repository.insertAudited(
      "cliente",
      client,
      eventOf(actor, "crear", "cliente", client.id),
    );
    const sub = newSubclient(randomUUID(), client.id, `Sede ${mark()}`, NOW);
    await repository.insertAudited(
      "subcliente",
      sub,
      eventOf(actor, "crear", "subcliente", sub.id),
    );
    const project = newProject(randomUUID(), `Proyecto ${mark()}`, null, NOW);
    await repository.insertAudited(
      "proyecto",
      project,
      eventOf(actor, "crear", "proyecto", project.id),
    );
    const block = newBlock(randomUUID(), `Depto ${mark()}`, `Bloque ${mark()}`, NOW);
    await repository.insertAudited("bloque", block, eventOf(actor, "crear", "bloque", block.id));
    const budget = newBudget(randomUUID(), `PRE-${mark()}`, client.id, null, NOW);
    await repository.insertBudgetAudited(budget, eventOf(actor, "crear", "presupuesto", budget.id));
    const entries = (await readAuditBy(app, actor)).length;
    const other = (id: string) => ({ id, createdAt: NOW, updatedAt: NOW });

    const results = [
      await repository.insertAudited(
        "subcliente",
        { ...sub, ...other(randomUUID()) },
        eventOf(actor, "crear", "subcliente", sub.id),
      ),
      await repository.insertAudited(
        "proyecto",
        { ...project, ...other(randomUUID()) },
        eventOf(actor, "crear", "proyecto", project.id),
      ),
      await repository.insertAudited(
        "bloque",
        { ...block, ...other(randomUUID()) },
        eventOf(actor, "crear", "bloque", block.id),
      ),
      await repository.insertBudgetAudited(
        { ...budget, ...other(randomUUID()) },
        eventOf(actor, "crear", "presupuesto", budget.id),
      ),
      await repository.updateAudited(
        "proyecto",
        { ...project, ...other(randomUUID()) },
        eventOf(actor, "editar", "proyecto", project.id),
      ),
      await repository.deleteBudgetAudited(
        randomUUID(),
        eventOf(actor, "borrar", "presupuesto", budget.id),
      ),
    ];

    expect(results).toEqual([
      "duplicado",
      "duplicado",
      "duplicado",
      "duplicado",
      "no_encontrado",
      "no_encontrado",
    ]);
    expect(await readAuditBy(app, actor)).toHaveLength(entries);
  });

  it("solo la clave exacta se traduce a duplicado: una clave ajena o un identificador repetido se propagan", async () => {
    const repository = new PostgresCatalogRepository(app);
    const actor = randomUUID();
    const client = newClient(randomUUID(), `Cliente ${mark()}`, NOW);
    await repository.insertAudited(
      "cliente",
      client,
      eventOf(actor, "crear", "cliente", client.id),
    );
    const entries = (await readAuditBy(app, actor)).length;
    const orphan = newSubclient(randomUUID(), randomUUID(), `Sede ${mark()}`, NOW);
    const sameId = { ...newClient(client.id, `Cliente ${mark()}`, NOW) };

    await expect(
      repository.insertAudited(
        "subcliente",
        orphan,
        eventOf(actor, "crear", "subcliente", orphan.id),
      ),
    ).rejects.toMatchObject({ code: "23503" });
    await expect(
      repository.insertAudited("cliente", sameId, eventOf(actor, "crear", "cliente", client.id)),
    ).rejects.toMatchObject({ code: "23505" });

    expect(await readAuditBy(app, actor)).toHaveLength(entries);
  });
});

describe("repositorio de catálogos en PostgreSQL: búsqueda", () => {
  it("% y _ del fragmento son texto literal también cuando el nombre los contiene", async () => {
    const repository = new PostgresCatalogRepository(app);
    const actor = randomUUID();
    const token = mark();
    const literal = newClient(randomUUID(), `Aa%b_c ${token}`, NOW);
    const plain = newClient(randomUUID(), `Aaxbyc ${token}`, NOW);
    for (const c of [literal, plain]) {
      await repository.insertAudited("cliente", c, eventOf(actor, "crear", "cliente", c.id));
    }
    const options = { includeInactive: true, limit: 50 };

    const percent = await repository.searchClients(`a%b`, options);
    const underscore = await repository.searchClients(`b_c ${token}`, options);
    const wildcardLike = await repository.searchClients(`a%c ${token}`, options);

    expect(percent.map((c) => c.id)).toContain(literal.id);
    expect(percent.map((c) => c.id)).not.toContain(plain.id);
    expect(underscore.map((c) => c.id)).toEqual([literal.id]);
    expect(wildcardLike).toEqual([]);
  });
});

describe("repositorio de catálogos en PostgreSQL: borrado lógico de presupuestos", () => {
  it("un presupuesto borrado desaparece de las lecturas y su número se puede volver a usar", async () => {
    const repository = new PostgresCatalogRepository(app);
    const actor = randomUUID();
    const client = newClient(randomUUID(), `Cliente ${mark()}`, NOW);
    await repository.insertAudited(
      "cliente",
      client,
      eventOf(actor, "crear", "cliente", client.id),
    );
    const number = `PRE-${mark()}`;
    const first = newBudget(randomUUID(), number, client.id, null, NOW);
    const second = newBudget(randomUUID(), number, client.id, null, NOW);
    await repository.insertBudgetAudited(first, eventOf(actor, "crear", "presupuesto", first.id));
    const clash = await repository.insertBudgetAudited(
      second,
      eventOf(actor, "crear", "presupuesto", second.id),
    );

    const deleted = await repository.deleteBudgetAudited(
      first.id,
      eventOf(actor, "borrar", "presupuesto", first.id, { occurredAt: LATER, after: null }),
    );
    const reused = await repository.insertBudgetAudited(
      second,
      eventOf(actor, "crear", "presupuesto", second.id),
    );

    expect(clash).toBe("duplicado");
    expect(deleted).toBe("ok");
    expect(reused).toBe("ok");
    expect(await repository.findBudget(first.id)).toBeNull();
    expect(await repository.findBudget(second.id)).toEqual(second);
    const listed = await repository.listBudgets({ includeInactive: true, clientId: client.id });
    expect(listed.map((b) => b.id)).toEqual([second.id]);
    // La fila sigue en la tabla, con la fecha del evento: el historial se conserva.
    const { rows } = await app.query<{ deleted_at: Date }>(
      "SELECT deleted_at FROM app.budgets WHERE id = $1",
      [first.id],
    );
    expect(rows).toEqual([{ deleted_at: LATER }]);
    // Un presupuesto borrado no se edita ni se vuelve a borrar.
    expect(
      await repository.updateBudgetAudited(
        { ...first, status: "cerrado", updatedAt: LATER },
        eventOf(actor, "editar", "presupuesto", first.id),
      ),
    ).toBe("no_encontrado");
  });
});
