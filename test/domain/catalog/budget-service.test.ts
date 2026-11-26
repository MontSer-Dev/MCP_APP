// Parte 11, T3 (S3.3, S3.5, S3.9; S4, S8a): servicio de presupuestos. Solo Administración los modifica; todos
// los roles ven la lista básica. Se usa la política real (`authorize`) y un puerto de horas simulado: las horas
// llegan en la Parte 12. Datos sintéticos.
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { AuditChangeLog, ChangeEvent } from "../../../src/domain/audit-changes.ts";
import { ROLES, type Role } from "../../../src/domain/authorization.ts";
import type { HoursOwnerKind, HoursUsage } from "../../../src/domain/catalog/catalog-repository.ts";
import { createBudgetService } from "../../../src/domain/catalog/budget-service.ts";
import { createCatalogService } from "../../../src/domain/catalog/catalog-service.ts";
import { InMemoryCatalogRepository } from "../../../src/persistence/in-memory-catalog-repository.ts";
import { authorize } from "../../../src/security/authorization.ts";

const AHORA = new Date("2026-12-02T08:30:00.000Z");

class FakeAuditLog implements AuditChangeLog {
  readonly events: ChangeEvent[] = [];
  failWith: Error | null = null;

  record(event: ChangeEvent): Promise<void> {
    if (this.failWith !== null) return Promise.reject(this.failWith);
    this.events.push(event);
    return Promise.resolve();
  }
}

class FakeHours implements HoursUsage {
  readonly withHours = new Set<string>();
  readonly asked: string[] = [];

  hasHours(kind: HoursOwnerKind, id: string): Promise<boolean> {
    this.asked.push(`${kind}:${id}`);
    return Promise.resolve(this.withHours.has(id));
  }
}

const actorOf = (role: Role | null) => ({ id: randomUUID(), role });
const admin = actorOf("administracion");

async function montar() {
  const auditLog = new FakeAuditLog();
  const hours = new FakeHours();
  const repository = new InMemoryCatalogRepository(auditLog);
  const budgets = createBudgetService({
    authorize,
    repository,
    hoursUsage: hours,
    now: () => AHORA,
  });
  const catalog = createCatalogService({ authorize, repository, now: () => AHORA });
  const created = await catalog.createClient(admin, { name: "Cliente A" });
  const other = await catalog.createClient(admin, { name: "Cliente B" });
  if (created.status !== "guardado" || other.status !== "guardado") throw new Error("no se creó");
  return { auditLog, hours, budgets, catalog, client: created.entity, otherClient: other.entity };
}

const rejectsWith = (promise: Promise<unknown>, code: string) =>
  expect(promise).rejects.toMatchObject({ name: "DomainError", code });

describe("presupuesto: número único y cliente obligatorio (prueba 3)", () => {
  it("crea un presupuesto con su número y cliente, abierto y activo", async () => {
    const { budgets, client } = await montar();

    const budget = await budgets.createBudget(admin, { number: "PRE-0001", clientId: client.id });

    expect(budget).toMatchObject({
      number: "PRE-0001",
      clientId: client.id,
      projectId: null,
      status: "abierto",
      active: true,
    });
  });

  it("el número es único sin distinguir mayúsculas ni acentos", async () => {
    const { budgets, client } = await montar();
    await budgets.createBudget(admin, { number: "Pré-0001", clientId: client.id });

    await rejectsWith(
      budgets.createBudget(admin, { number: " PRE-0001 ", clientId: client.id }),
      "entrada_invalida",
    );
  });

  it("el cliente es obligatorio y debe existir y estar activo", async () => {
    const { budgets, catalog, client } = await montar();
    await catalog.deactivate(admin, "cliente", client.id);

    await rejectsWith(
      budgets.createBudget(admin, { number: "PRE-1" } as unknown as {
        number: string;
        clientId: string;
      }),
      "entrada_invalida",
    );
    await rejectsWith(
      budgets.createBudget(admin, { number: "PRE-1", clientId: "" }),
      "entrada_invalida",
    );
    await rejectsWith(
      budgets.createBudget(admin, { number: "PRE-1", clientId: randomUUID() }),
      "no_encontrada",
    );
    await rejectsWith(
      budgets.createBudget(admin, { number: "PRE-1", clientId: client.id }),
      "entrada_invalida",
    );
  });

  it("el número se valida: vacío, solo invisible o de más de 40 caracteres se rechaza", async () => {
    const { budgets, client } = await montar();

    for (const number of ["", "​", "n".repeat(41)]) {
      await rejectsWith(
        budgets.createBudget(admin, { number, clientId: client.id }),
        "entrada_invalida",
      );
    }
  });

  it("vinculado a un proyecto, ambos deben ser del mismo cliente", async () => {
    const { budgets, catalog, client, otherClient } = await montar();
    const same = await catalog.createProject(admin, { name: "P1", clientId: client.id });
    const different = await catalog.createProject(admin, { name: "P2", clientId: otherClient.id });
    const noClient = await catalog.createProject(admin, { name: "P3" });
    if (
      same.status !== "guardado" ||
      different.status !== "guardado" ||
      noClient.status !== "guardado"
    ) {
      throw new Error("no se creó");
    }

    const ok = await budgets.createBudget(admin, {
      number: "A",
      clientId: client.id,
      projectId: same.entity.id,
    });

    expect(ok.projectId).toBe(same.entity.id);
    for (const [number, projectId] of [
      ["B", different.entity.id],
      ["C", noClient.entity.id],
      ["D", randomUUID()],
    ] as const) {
      await rejectsWith(
        budgets.createBudget(admin, { number, clientId: client.id, projectId }),
        "entrada_invalida",
      );
    }
  });

  it("varios presupuestos pueden colgar del mismo proyecto", async () => {
    const { budgets, catalog, client } = await montar();
    const project = await catalog.createProject(admin, { name: "P1", clientId: client.id });
    if (project.status !== "guardado") throw new Error("no se creó");

    await budgets.createBudget(admin, {
      number: "A",
      clientId: client.id,
      projectId: project.entity.id,
    });
    await budgets.createBudget(admin, {
      number: "B",
      clientId: client.id,
      projectId: project.entity.id,
    });

    const list = await budgets.listBudgets(admin, { projectId: project.entity.id });
    expect(list.map((b) => b.number)).toEqual(["A", "B"]);
  });

  it("editar: cambiar el cliente o el proyecto mantiene la regla del mismo cliente", async () => {
    const { budgets, catalog, client, otherClient } = await montar();
    const project = await catalog.createProject(admin, { name: "P1", clientId: client.id });
    if (project.status !== "guardado") throw new Error("no se creó");
    const budget = await budgets.createBudget(admin, {
      number: "A",
      clientId: client.id,
      projectId: project.entity.id,
    });

    await rejectsWith(
      budgets.editBudget(admin, budget.id, { clientId: otherClient.id }),
      "entrada_invalida",
    );
    const unlinked = await budgets.editBudget(admin, budget.id, { projectId: null });
    const moved = await budgets.editBudget(admin, budget.id, { clientId: otherClient.id });

    expect(unlinked.projectId).toBeNull();
    expect(moved.clientId).toBe(otherClient.id);
    await rejectsWith(
      budgets.editBudget(admin, budget.id, { projectId: project.entity.id }),
      "entrada_invalida",
    );
  });

  it("editar: el número no puede repetir el de otro presupuesto; el estado se cierra y se reabre", async () => {
    const { budgets, client } = await montar();
    await budgets.createBudget(admin, { number: "A", clientId: client.id });
    const b = await budgets.createBudget(admin, { number: "B", clientId: client.id });

    await rejectsWith(budgets.editBudget(admin, b.id, { number: "a" }), "entrada_invalida");
    const closed = await budgets.editBudget(admin, b.id, { status: "cerrado" });
    expect(closed.status).toBe("cerrado");
    await rejectsWith(budgets.editBudget(admin, randomUUID(), { number: "Z" }), "no_encontrada");
  });

  it("cambiar el cliente de un proyecto con presupuestos de otro cliente se rechaza", async () => {
    const { budgets, catalog, client, otherClient } = await montar();
    const project = await catalog.createProject(admin, { name: "P1", clientId: client.id });
    if (project.status !== "guardado") throw new Error("no se creó");
    await budgets.createBudget(admin, {
      number: "A",
      clientId: client.id,
      projectId: project.entity.id,
    });

    await rejectsWith(
      catalog.editProject(admin, project.entity.id, { clientId: otherClient.id }),
      "entrada_invalida",
    );
    expect(await catalog.getEntity(admin, "proyecto", project.entity.id)).toMatchObject({
      clientId: client.id,
    });
  });
});

describe("autorización de presupuestos (prueba 5; S8a)", () => {
  const OTHERS: readonly (Role | null)[] = [...ROLES.filter((r) => r !== "administracion"), null];

  it.each(OTHERS)(
    "el rol %s no puede crear, editar, desactivar, reactivar ni borrar, y no se toca nada",
    async (role) => {
      const { auditLog, budgets, client, hours } = await montar();
      const existing = await budgets.createBudget(admin, { number: "A", clientId: client.id });
      const actor = actorOf(role);
      const events = auditLog.events.length;

      const attempts = [
        budgets.createBudget(actor, { number: "NUEVO", clientId: client.id }),
        budgets.editBudget(actor, existing.id, { number: "OTRO" }),
        budgets.deactivateBudget(actor, existing.id),
        budgets.reactivateBudget(actor, existing.id),
        budgets.deleteBudget(actor, existing.id),
        budgets.listBudgets(actor, { includeInactive: true }),
      ];

      for (const attempt of attempts) await rejectsWith(attempt, "no_autorizado");
      expect(auditLog.events).toHaveLength(events);
      expect(hours.asked).toEqual([]);
      expect(await budgets.listBudgets(admin, { includeInactive: true })).toMatchObject([
        { number: "A", active: true },
      ]);
    },
  );

  it.each(ROLES)(
    "el rol %s ve la lista básica: número, cliente, proyecto y estado",
    async (role) => {
      const { budgets, client } = await montar();
      const created = await budgets.createBudget(admin, { number: "A", clientId: client.id });

      const list = await budgets.listBudgets(actorOf(role), { clientId: client.id });

      expect(list).toEqual([
        {
          id: created.id,
          number: "A",
          clientId: client.id,
          projectId: null,
          status: "abierto",
          active: true,
        },
      ]);
    },
  );

  it("un rol nulo no ve ni la lista", async () => {
    const { budgets } = await montar();

    await rejectsWith(budgets.listBudgets(actorOf(null), {}), "no_autorizado");
  });
});

describe("listar presupuestos", () => {
  it("filtra por cliente y por proyecto y oculta los inactivos; Administración puede pedirlos", async () => {
    const { budgets, client, otherClient } = await montar();
    const a = await budgets.createBudget(admin, { number: "A", clientId: client.id });
    await budgets.createBudget(admin, { number: "B", clientId: otherClient.id });
    const off = await budgets.createBudget(admin, { number: "C", clientId: client.id });
    await budgets.deactivateBudget(admin, off.id);

    const active = await budgets.listBudgets(actorOf("tecnico"), { clientId: client.id });
    const all = await budgets.listBudgets(admin, { clientId: client.id, includeInactive: true });

    expect(active.map((b) => b.id)).toEqual([a.id]);
    expect(all.map((b) => b.number)).toEqual(["A", "C"]);
  });
});

describe("borrar y desactivar presupuestos (prueba 9; D10, D12)", () => {
  it("un presupuesto sin horas se borra, con su auditoría", async () => {
    const { auditLog, budgets, client, hours } = await montar();
    const budget = await budgets.createBudget(admin, { number: "A", clientId: client.id });

    await budgets.deleteBudget(admin, budget.id);

    expect(hours.asked).toEqual([`presupuesto:${budget.id}`]);
    expect(await budgets.listBudgets(admin, { includeInactive: true })).toEqual([]);
    expect(auditLog.events.at(-1)).toMatchObject({
      actor: admin.id,
      action: "borrar",
      resourceType: "presupuesto",
      resource: budget.id,
      before: {
        number: "A",
        clientId: client.id,
        projectId: null,
        status: "abierto",
        active: true,
      },
      after: null,
    });
  });

  it("uno con horas no se borra: se rechaza indicando que se desactive, y se conserva", async () => {
    const { auditLog, budgets, client, hours } = await montar();
    const budget = await budgets.createBudget(admin, { number: "A", clientId: client.id });
    hours.withHours.add(budget.id);
    const events = auditLog.events.length;

    await expect(budgets.deleteBudget(admin, budget.id)).rejects.toMatchObject({
      code: "entrada_invalida",
      message: expect.stringContaining("desactív") as unknown,
    });

    expect(auditLog.events).toHaveLength(events);
    expect(await budgets.listBudgets(admin, { includeInactive: true })).toHaveLength(1);
  });

  it("desactivarlo lo deja de ofrecer a los demás, pero Administración lo sigue viendo para los informes", async () => {
    const { budgets, client, hours } = await montar();
    const budget = await budgets.createBudget(admin, { number: "A", clientId: client.id });
    hours.withHours.add(budget.id);

    const off = await budgets.deactivateBudget(admin, budget.id);

    expect(off.active).toBe(false);
    expect(await budgets.listBudgets(actorOf("tecnico"), {})).toEqual([]);
    expect(await budgets.listBudgets(admin, { includeInactive: true })).toHaveLength(1);
    const back = await budgets.reactivateBudget(admin, budget.id);
    expect(back.active).toBe(true);
  });

  it("borrar uno que no existe responde «no encontrada»", async () => {
    const { budgets } = await montar();

    await rejectsWith(budgets.deleteBudget(admin, randomUUID()), "no_encontrada");
  });

  it("si la auditoría falla al borrar, el presupuesto sigue ahí", async () => {
    const { auditLog, budgets, client } = await montar();
    const budget = await budgets.createBudget(admin, { number: "A", clientId: client.id });
    auditLog.failWith = new Error("auditoría caída");

    await expect(budgets.deleteBudget(admin, budget.id)).rejects.toThrow("auditoría caída");

    auditLog.failWith = null;
    expect(await budgets.listBudgets(admin, {})).toHaveLength(1);
  });
});

// Comprobación previa del borrado (permiso de un solo uso en la capa MCP): misma política que deleteBudget,
// pero sin borrar ni auditar nada.
describe("checkDeleteBudget: comprobación previa sin borrar", () => {
  it("Administración con un presupuesto sin horas pasa, y no borra ni audita", async () => {
    const { auditLog, budgets, client } = await montar();
    const budget = await budgets.createBudget(admin, { number: "A", clientId: client.id });
    const events = auditLog.events.length;

    await expect(budgets.checkDeleteBudget(admin, budget.id)).resolves.toBeUndefined();

    expect(auditLog.events).toHaveLength(events);
    expect(await budgets.listBudgets(admin, { includeInactive: true })).toHaveLength(1);
  });

  it.each([...ROLES.filter((r) => r !== "administracion"), null])(
    "el rol %s recibe no_autorizado sin que se pregunte por las horas",
    async (role) => {
      const { budgets, client, hours } = await montar();
      const budget = await budgets.createBudget(admin, { number: "A", clientId: client.id });

      await rejectsWith(budgets.checkDeleteBudget(actorOf(role), budget.id), "no_autorizado");

      expect(hours.asked).toEqual([]);
    },
  );

  it("un presupuesto que no existe responde no_encontrada", async () => {
    const { budgets } = await montar();

    await rejectsWith(budgets.checkDeleteBudget(admin, randomUUID()), "no_encontrada");
  });

  it("uno con horas se rechaza indicando que se desactive", async () => {
    const { budgets, client, hours } = await montar();
    const budget = await budgets.createBudget(admin, { number: "A", clientId: client.id });
    hours.withHours.add(budget.id);

    await expect(budgets.checkDeleteBudget(admin, budget.id)).rejects.toMatchObject({
      code: "entrada_invalida",
      message: expect.stringContaining("desactív") as unknown,
    });
  });
});

describe("auditoría de presupuestos (S4)", () => {
  it("crear y editar dejan eventos del actor con los campos que cambian", async () => {
    const { auditLog, budgets, client } = await montar();
    const budget = await budgets.createBudget(admin, { number: "A", clientId: client.id });

    await budgets.editBudget(admin, budget.id, { status: "cerrado" });
    await budgets.editBudget(admin, budget.id, { status: "cerrado" });

    const mine = auditLog.events.filter((e) => e.resourceType === "presupuesto");
    expect(mine).toEqual([
      expect.objectContaining({
        actor: admin.id,
        action: "crear",
        resource: budget.id,
        before: null,
        after: {
          number: "A",
          clientId: client.id,
          projectId: null,
          status: "abierto",
          active: true,
        },
      }),
      expect.objectContaining({
        action: "editar",
        before: { status: "abierto" },
        after: { status: "cerrado" },
      }),
    ]);
  });

  it("si la auditoría falla al crear, el presupuesto no queda", async () => {
    const { auditLog, budgets, client } = await montar();
    auditLog.failWith = new Error("auditoría caída");

    await expect(
      budgets.createBudget(admin, { number: "A", clientId: client.id }),
    ).rejects.toThrow();

    auditLog.failWith = null;
    expect(await budgets.listBudgets(admin, { includeInactive: true })).toEqual([]);
  });
});
