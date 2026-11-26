// Aplicar el plan (Parte 11, T8; S3.7, S4, S5 ciclo 4): crea las entidades por orden de dependencias con el
// servicio de catálogos y un actor de importación. Repositorio en memoria; datos SINTÉTICOS.
import { describe, expect, it } from "vitest";
import { createCatalogService } from "../../src/domain/catalog/catalog-service.ts";
import { type CatalogRepository } from "../../src/domain/catalog/catalog-repository.ts";
import { type CatalogKind } from "../../src/domain/catalog/entities.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryCatalogRepository } from "../../src/persistence/in-memory-catalog-repository.ts";
import { hookInserts } from "./repository-hook.ts";
import { authorize } from "../../src/security/authorization.ts";
import {
  IMPORT_ACTOR,
  IMPORT_ACTOR_ID,
  applyPlan,
  readExistingCatalog,
} from "../../src/import/apply.ts";
import {
  planImport,
  type ImportPlan,
  type SheetRow,
  type Workbook,
} from "../../src/import/plan.ts";

function sheet(...records: Record<string, string>[]): SheetRow[] {
  return records.map((record, index) => ({
    rowNumber: index + 2,
    cells: Object.fromEntries(
      Object.entries(record).map(([column, text]) => [column, { text, isFormula: false }]),
    ),
  }));
}

const workbook: Workbook = {
  clientes: sheet({ Nombre: "Cliente Ejemplo Alfa" }, { Nombre: "Cliente Ejemplo Beta" }),
  subclientes: sheet({ Cliente: "cliente ejemplo alfa", Nombre: "Subcliente Ejemplo Uno" }),
  proyectos: sheet(
    { Nombre: "Proyecto Ejemplo Uno", Cliente: "Cliente Ejemplo Beta", Estado: "cerrado" },
    { Nombre: "Proyecto Ejemplo Dos", Cliente: "", Estado: "" },
  ),
  bloques: sheet({ Departamento: "Departamento Ejemplo", Nombre: "Bloque Ejemplo Uno" }),
};

function setup(repository?: CatalogRepository) {
  const audit = new InMemoryAuditChanges();
  const repo = repository ?? new InMemoryCatalogRepository(audit);
  return { audit, repo };
}

const total = async (repo: CatalogRepository): Promise<number> => {
  const kinds: CatalogKind[] = ["cliente", "subcliente", "proyecto", "bloque"];
  let count = 0;
  for (const kind of kinds) count += (await repo.list(kind, { includeInactive: true })).length;
  return count;
};

describe("applyPlan", () => {
  it("el actor de importación es un UUID fijo, sin dígitos repetidos, con rol administracion", () => {
    expect(IMPORT_ACTOR_ID).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(IMPORT_ACTOR_ID).not.toMatch(/(\d)\1/);
    expect(IMPORT_ACTOR).toEqual({ id: IMPORT_ACTOR_ID, role: "administracion" });
  });

  it("crea todo lo del plan, con sus relaciones y estados, y devuelve recuentos reales", async () => {
    const { repo } = setup();
    const plan = planImport(workbook);
    const result = await applyPlan(plan, repo);

    expect(result.created).toEqual({ clientes: 2, subclientes: 1, proyectos: 2, bloques: 1 });
    expect(result.notCreated).toEqual([]);
    const clients = await repo.list("cliente", { includeInactive: true });
    const alfa = clients.find((c) => c.name === "Cliente Ejemplo Alfa");
    const beta = clients.find((c) => c.name === "Cliente Ejemplo Beta");
    const [subclient] = await repo.list("subcliente", { includeInactive: true });
    expect(subclient?.clientId).toBe(alfa?.id);
    const projects = await repo.list("proyecto", { includeInactive: true });
    const one = projects.find((p) => p.name === "Proyecto Ejemplo Uno");
    const two = projects.find((p) => p.name === "Proyecto Ejemplo Dos");
    expect(one).toMatchObject({ clientId: beta?.id, status: "cerrado" });
    expect(two).toMatchObject({ clientId: null, status: "abierto" });
    expect(await repo.list("bloque", { includeInactive: true })).toHaveLength(1);
  });

  it("crea por orden de dependencias: clientes, luego subclientes y proyectos, luego bloques", async () => {
    const audit = new InMemoryAuditChanges();
    const inner = new InMemoryCatalogRepository(audit);
    const order: CatalogKind[] = [];
    const spy = hookInserts(inner, (kind) => {
      order.push(kind);
    });
    await applyPlan(planImport(workbook), spy);
    const firstIndex = (kind: CatalogKind): number => order.indexOf(kind);
    const lastIndex = (kind: CatalogKind): number => order.lastIndexOf(kind);
    expect(lastIndex("cliente")).toBeLessThan(firstIndex("subcliente"));
    expect(lastIndex("cliente")).toBeLessThan(firstIndex("proyecto"));
    expect(lastIndex("subcliente")).toBeLessThan(firstIndex("bloque"));
    expect(lastIndex("proyecto")).toBeLessThan(firstIndex("bloque"));
  });

  it("deja la auditoría de cada alta con el actor de importación", async () => {
    const { repo, audit } = setup();
    await applyPlan(planImport(workbook), repo);
    const events = audit.events().filter((event) => event.action === "crear");
    expect(events.length).toBeGreaterThanOrEqual(6);
    expect(new Set(events.map((event) => event.actor))).toEqual(new Set([IMPORT_ACTOR_ID]));
  });

  it("es idempotente: planificar y aplicar otra vez sobre lo ya importado no crea nada", async () => {
    const { repo } = setup();
    await applyPlan(planImport(workbook), repo);
    const before = await total(repo);

    const second = planImport(workbook, await readExistingCatalog(repo));
    expect(second.create).toEqual({ clients: [], subclients: [], projects: [], blocks: [] });
    const result = await applyPlan(second, repo);
    expect(result.created).toEqual({ clientes: 0, subclientes: 0, proyectos: 0, bloques: 0 });
    expect(await total(repo)).toBe(before);
  });

  it("el catálogo existente incluye también lo desactivado y los subclientes con el nombre de su cliente", async () => {
    const { repo } = setup();
    const service = createCatalogService({ authorize, repository: repo });
    const created = await service.createClient(IMPORT_ACTOR, { name: "Cliente Ejemplo Gamma" });
    if (created.status !== "guardado") throw new Error("no se creó");
    await service.createSubclient(IMPORT_ACTOR, {
      clientId: created.entity.id,
      name: "Subcliente Ejemplo Tres",
    });
    await service.deactivate(IMPORT_ACTOR, "cliente", created.entity.id);

    const existing = await readExistingCatalog(repo);
    expect(existing.clients).toEqual(["Cliente Ejemplo Gamma"]);
    expect(existing.subclients).toEqual([
      { client: "Cliente Ejemplo Gamma", name: "Subcliente Ejemplo Tres" },
    ]);
  });

  it("un posible duplicado que marca el servicio NO se confirma: queda sin crear y se informa sin valores", async () => {
    const { repo } = setup();
    const service = createCatalogService({ authorize, repository: repo });
    await service.createClient(IMPORT_ACTOR, { name: "Cliente Ejemplo Delta" });
    // Plan hecho con un catálogo antiguo (sin ese cliente): el servicio sí lo ve parecido.
    const stale = planImport({
      clientes: sheet({ Nombre: "CLIENTE ejemplo delta" }),
      subclientes: sheet({ Cliente: "CLIENTE ejemplo delta", Nombre: "Subcliente Ejemplo Cuatro" }),
      proyectos: [],
      bloques: [],
    });
    const result = await applyPlan(stale, repo);

    expect(result.created.clientes).toBe(0);
    expect(await repo.list("cliente", { includeInactive: true })).toHaveLength(1);
    expect(result.notCreated).toEqual([
      { sheet: "clientes", row: 2, reason: "POSSIBLE_DUPLICATE" },
    ]);
  });

  it("una fila hija sin su cliente disponible no se crea y se informa", async () => {
    const { repo } = setup();
    const plan: ImportPlan = {
      create: {
        clients: [],
        subclients: [{ row: 7, client: "Cliente Inexistente Ejemplo", name: "Subcliente Ejemplo" }],
        projects: [
          {
            row: 8,
            name: "Proyecto Huérfano Ejemplo",
            client: "Cliente Inexistente Ejemplo",
            state: "abierto",
          },
        ],
        blocks: [],
      },
      skipped: [],
      rejected: [],
      warnings: [],
      emptyRows: { clientes: 0, subclientes: 0, proyectos: 0, bloques: 0 },
      rowsRead: { clientes: 0, subclientes: 1, proyectos: 1, bloques: 0 },
    };
    const result = await applyPlan(plan, repo);
    expect(result.notCreated).toEqual([
      { sheet: "subclientes", row: 7, reason: "PARENT_NOT_AVAILABLE" },
      { sheet: "proyectos", row: 8, reason: "PARENT_NOT_AVAILABLE" },
    ]);
    expect(await total(repo)).toBe(0);
  });

  it("el resultado nunca contiene valores de celda", async () => {
    const { repo } = setup();
    const result = await applyPlan(planImport(workbook), repo);
    const text = JSON.stringify(result);
    expect(text).not.toContain("Ejemplo");
  });

  it("un fallo inesperado del repositorio se propaga (no se oculta ni se da por bueno)", async () => {
    const inner = new InMemoryCatalogRepository(new InMemoryAuditChanges());
    const failing = hookInserts(inner, () => Promise.reject(new Error("fallo de prueba")));
    await expect(applyPlan(planImport(workbook), failing)).rejects.toThrow("fallo de prueba");
  });
});
