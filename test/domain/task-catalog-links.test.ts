// Parte 12 (S5, prueba 10): las tareas se amplían con cliente, subcliente opcional, presupuesto opcional,
// proyecto y bloque. Las reglas se comprueban en el servicio con el puerto del catálogo. Datos sintéticos.
import { describe, expect, it } from "vitest";
import { DomainError } from "../../src/domain/errors.ts";
import type { ChangeEvent } from "../../src/domain/audit-changes.ts";
import {
  newBlock,
  newBudget,
  newClient,
  newProject,
  newSubclient,
  type Block,
  type Client,
  type Project,
  type Subclient,
} from "../../src/domain/catalog/entities.ts";
import { createTaskService, type TaskActor } from "../../src/domain/task-service.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryCatalogRepository } from "../../src/persistence/in-memory-catalog-repository.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { authorize } from "../../src/security/authorization.ts";

const PEPE = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const AHORA = new Date("2026-11-21T10:00:00.000Z");
const tecnico: TaskActor = { id: PEPE, role: "tecnico" };

const ID = {
  clienteA: "a1000000-0000-4000-8000-000000000001",
  clienteB: "a1000000-0000-4000-8000-000000000002",
  subclienteA: "a2000000-0000-4000-8000-000000000001",
  subclienteB: "a2000000-0000-4000-8000-000000000002",
  presupuestoA: "a3000000-0000-4000-8000-000000000001",
  presupuestoB: "a3000000-0000-4000-8000-000000000002",
  proyecto: "a4000000-0000-4000-8000-000000000001",
  bloque: "a5000000-0000-4000-8000-000000000001",
  inexistente: "a9000000-0000-4000-8000-000000000009",
};

const evento: ChangeEvent = {
  occurredAt: AHORA,
  actor: PEPE,
  action: "crear",
  resourceType: "cliente",
  resource: null,
  before: null,
  after: null,
  reason: null,
  correlation: null,
};

async function escenario() {
  const catalog = new InMemoryCatalogRepository();
  await catalog.insertAudited("cliente", newClient(ID.clienteA, "Cliente Alfa", AHORA), evento);
  await catalog.insertAudited("cliente", newClient(ID.clienteB, "Cliente Beta", AHORA), evento);
  await catalog.insertAudited(
    "subcliente",
    newSubclient(ID.subclienteA, ID.clienteA, "Sub Alfa", AHORA),
    evento,
  );
  await catalog.insertAudited(
    "subcliente",
    newSubclient(ID.subclienteB, ID.clienteB, "Sub Beta", AHORA),
    evento,
  );
  await catalog.insertBudgetAudited(
    newBudget(ID.presupuestoA, "P-001", ID.clienteA, null, AHORA),
    evento,
  );
  await catalog.insertBudgetAudited(
    newBudget(ID.presupuestoB, "P-002", ID.clienteB, null, AHORA),
    evento,
  );
  await catalog.insertAudited(
    "proyecto",
    newProject(ID.proyecto, "Proyecto Uno", null, AHORA),
    evento,
  );
  await catalog.insertAudited("bloque", newBlock(ID.bloque, "Taller", "Bloque Uno", AHORA), evento);

  const auditoria = new InMemoryAuditChanges();
  const repository = new InMemoryTaskRepository(auditoria);
  let n = 0;
  const service = createTaskService({
    authorize,
    isMonthOpen: () => Promise.resolve(true),
    repository,
    catalog,
    now: () => AHORA,
    newId: () => `3f8b5a2e-6c1d-4e9a-8b7f-${String((n += 1)).padStart(12, "0")}`,
  });
  return { catalog, repository, service, auditoria };
}

async function rechazo(promesa: Promise<unknown>): Promise<DomainError> {
  try {
    await promesa;
  } catch (error) {
    if (error instanceof DomainError) return error;
    throw error;
  }
  throw new Error("Debía rechazarse y no se rechazó.");
}

type Catalogo = Awaited<ReturnType<typeof escenario>>["catalog"];

async function cambiarCliente(catalog: Catalogo, cambios: Partial<Client>): Promise<void> {
  const actual = (await catalog.find("cliente", ID.clienteA)) as Client;
  await catalog.updateAudited("cliente", { ...actual, ...cambios }, evento);
}
async function cambiarSubcliente(catalog: Catalogo, cambios: Partial<Subclient>): Promise<void> {
  const actual = (await catalog.find("subcliente", ID.subclienteB)) as Subclient;
  await catalog.updateAudited("subcliente", { ...actual, ...cambios }, evento);
}
async function cambiarProyecto(catalog: Catalogo, cambios: Partial<Project>): Promise<void> {
  const actual = (await catalog.find("proyecto", ID.proyecto)) as Project;
  await catalog.updateAudited("proyecto", { ...actual, ...cambios }, evento);
}
async function cambiarBloque(catalog: Catalogo, cambios: Partial<Block>): Promise<void> {
  const actual = (await catalog.find("bloque", ID.bloque)) as Block;
  await catalog.updateAudited("bloque", { ...actual, ...cambios }, evento);
}

describe("crear tarea con vínculos del catálogo", () => {
  it("guarda cliente, subcliente, presupuesto, proyecto y bloque", async () => {
    const { service, repository } = await escenario();

    const tarea = await service.createTask(tecnico, {
      title: "Montar informe",
      clientId: ID.clienteA,
      subclientId: ID.subclienteA,
      budgetId: ID.presupuestoA,
      projectId: ID.proyecto,
      blockId: ID.bloque,
    });

    expect(tarea).toMatchObject({
      clientId: ID.clienteA,
      subclientId: ID.subclienteA,
      budgetId: ID.presupuestoA,
      projectId: ID.proyecto,
      blockId: ID.bloque,
    });
    expect(repository.snapshot()).toEqual([tarea]);
  });

  it("sin vínculos se crea igual que antes (comportamiento previo)", async () => {
    const { service } = await escenario();

    const tarea = await service.createTask(tecnico, { title: "Comprar pan" });

    expect(tarea).toEqual({
      id: "3f8b5a2e-6c1d-4e9a-8b7f-000000000001",
      ownerId: PEPE,
      title: "Comprar pan",
      description: null,
      priority: "media",
      status: "pendiente",
      dueDate: null,
      createdAt: AHORA,
      updatedAt: AHORA,
      deletedAt: null,
    });
  });

  it("prueba 10: rechaza un presupuesto de otro cliente, con mensaje claro y genérico", async () => {
    const { service, repository } = await escenario();

    const error = await rechazo(
      service.createTask(tecnico, {
        title: "Intento",
        clientId: ID.clienteA,
        budgetId: ID.presupuestoB,
      }),
    );

    expect(error.code).toBe("entrada_invalida");
    expect(error.message).toBe("El presupuesto no pertenece al cliente indicado.");
    expect(repository.snapshot()).toEqual([]);
  });

  it("un presupuesto inexistente responde igual que uno ajeno", async () => {
    const { service } = await escenario();

    const error = await rechazo(
      service.createTask(tecnico, {
        title: "Intento",
        clientId: ID.clienteA,
        budgetId: ID.inexistente,
      }),
    );

    expect(error.message).toBe("El presupuesto no pertenece al cliente indicado.");
  });

  it("rechaza un subcliente de otro cliente y uno inexistente con el mismo mensaje", async () => {
    const { service } = await escenario();
    const ajeno = await rechazo(
      service.createTask(tecnico, {
        title: "x",
        clientId: ID.clienteA,
        subclientId: ID.subclienteB,
      }),
    );
    const inexistente = await rechazo(
      service.createTask(tecnico, {
        title: "x",
        clientId: ID.clienteA,
        subclientId: ID.inexistente,
      }),
    );

    expect(ajeno.message).toBe("El subcliente no pertenece al cliente indicado.");
    expect(inexistente.message).toBe(ajeno.message);
  });

  it("un subcliente o un presupuesto exigen cliente", async () => {
    const { service } = await escenario();

    const sub = await rechazo(
      service.createTask(tecnico, { title: "x", subclientId: ID.subclienteA }),
    );
    const pres = await rechazo(
      service.createTask(tecnico, { title: "x", budgetId: ID.presupuestoA }),
    );

    expect(sub.code).toBe("entrada_invalida");
    expect(pres.code).toBe("entrada_invalida");
  });

  it("rechaza referencias inexistentes de cliente, proyecto y bloque", async () => {
    const { service } = await escenario();

    for (const links of [
      { clientId: ID.inexistente },
      { projectId: ID.inexistente },
      { blockId: ID.inexistente },
    ]) {
      const error = await rechazo(service.createTask(tecnico, { title: "x", ...links }));
      expect(error.code).toBe("entrada_invalida");
    }
  });

  it("rechaza un cliente, un subcliente, un proyecto o un bloque desactivados", async () => {
    const { service, catalog } = await escenario();
    await cambiarCliente(catalog, { active: false });
    await cambiarSubcliente(catalog, { active: false });
    await cambiarProyecto(catalog, { active: false });
    await cambiarBloque(catalog, { active: false });

    for (const links of [
      { clientId: ID.clienteA },
      { clientId: ID.clienteB, subclientId: ID.subclienteB },
      { projectId: ID.proyecto },
      { blockId: ID.bloque },
    ]) {
      const error = await rechazo(service.createTask(tecnico, { title: "x", ...links }));
      expect(error.code).toBe("entrada_invalida");
    }
  });

  it("un proyecto cerrado no admite tareas nuevas", async () => {
    const { service, catalog } = await escenario();
    await cambiarProyecto(catalog, { status: "cerrado" });

    const error = await rechazo(
      service.createTask(tecnico, { title: "x", projectId: ID.proyecto }),
    );

    expect(error.code).toBe("entrada_invalida");
  });

  it("sin puerto de catálogo, un vínculo se rechaza (nunca se acepta sin comprobar)", async () => {
    const service = createTaskService({
      authorize,
      isMonthOpen: () => Promise.resolve(true),
      repository: new InMemoryTaskRepository(),
    });

    const error = await rechazo(service.createTask(tecnico, { title: "x", clientId: ID.clienteA }));

    expect(error.code).toBe("entrada_invalida");
  });
});

describe("editar tarea con vínculos del catálogo", () => {
  it("añade y vacía vínculos", async () => {
    const { service } = await escenario();
    const tarea = await service.createTask(tecnico, { title: "Base" });

    const editada = await service.editTask(tecnico, tarea.id, {
      clientId: ID.clienteA,
      budgetId: ID.presupuestoA,
    });
    expect(editada).toMatchObject({ clientId: ID.clienteA, budgetId: ID.presupuestoA });

    const vaciada = await service.editTask(tecnico, tarea.id, { budgetId: null });
    expect(vaciada.budgetId).toBeUndefined();
    expect(vaciada.clientId).toBe(ID.clienteA);
  });

  it("registra los vínculos en la auditoría de la corrección", async () => {
    const { service, auditoria } = await escenario();
    const tarea = await service.createTask(tecnico, { title: "Base" });

    await service.editTask(tecnico, tarea.id, { clientId: ID.clienteA });

    expect(auditoria.events()).toHaveLength(1);
    expect(auditoria.events()[0]).toMatchObject({
      resourceType: "tarea",
      before: { clientId: null },
      after: { clientId: ID.clienteA },
    });
  });

  it("prueba 10: rechaza cambiar a un presupuesto de otro cliente", async () => {
    const { service } = await escenario();
    const tarea = await service.createTask(tecnico, { title: "Base", clientId: ID.clienteA });

    const error = await rechazo(service.editTask(tecnico, tarea.id, { budgetId: ID.presupuestoB }));

    expect(error.message).toBe("El presupuesto no pertenece al cliente indicado.");
  });

  it("cambiar de cliente deja de valer el subcliente y el presupuesto anteriores", async () => {
    const { service } = await escenario();
    const tarea = await service.createTask(tecnico, {
      title: "Base",
      clientId: ID.clienteA,
      subclientId: ID.subclienteA,
      budgetId: ID.presupuestoA,
    });

    const error = await rechazo(service.editTask(tecnico, tarea.id, { clientId: ID.clienteB }));
    expect(error.code).toBe("entrada_invalida");

    const bien = await service.editTask(tecnico, tarea.id, {
      clientId: ID.clienteB,
      subclientId: null,
      budgetId: null,
    });
    expect(bien.clientId).toBe(ID.clienteB);
  });

  it("vaciar el cliente con subcliente o presupuesto vigentes se rechaza", async () => {
    const { service } = await escenario();
    const tarea = await service.createTask(tecnico, {
      title: "Base",
      clientId: ID.clienteA,
      subclientId: ID.subclienteA,
    });

    const error = await rechazo(service.editTask(tecnico, tarea.id, { clientId: null }));

    expect(error.code).toBe("entrada_invalida");
  });

  it("editar solo el título no revalida vínculos que ya existían (proyecto cerrado después)", async () => {
    const { service, catalog } = await escenario();
    const tarea = await service.createTask(tecnico, { title: "Base", projectId: ID.proyecto });
    await cambiarProyecto(catalog, { status: "cerrado" });

    const editada = await service.editTask(tecnico, tarea.id, { title: "Nuevo título" });

    expect(editada.title).toBe("Nuevo título");
    expect(editada.projectId).toBe(ID.proyecto);
  });

  it("no se puede asignar un proyecto cerrado a una tarea existente", async () => {
    const { service, catalog } = await escenario();
    const tarea = await service.createTask(tecnico, { title: "Base" });
    await cambiarProyecto(catalog, { status: "cerrado" });

    const error = await rechazo(service.editTask(tecnico, tarea.id, { projectId: ID.proyecto }));

    expect(error.code).toBe("entrada_invalida");
  });

  it("sin vínculos, editar sigue igual que antes (comportamiento previo)", async () => {
    const { service } = await escenario();
    const tarea = await service.createTask(tecnico, { title: "Base" });

    const editada = await service.editTask(tecnico, tarea.id, { priority: "alta" });

    expect(editada).toEqual({ ...tarea, priority: "alta", updatedAt: AHORA });
  });
});
