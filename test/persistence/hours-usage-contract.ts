// Parte 12, S10 (S3.9, D12): contrato común del puerto `HoursUsage`. La misma batería se ejecuta contra la
// implementación en memoria y contra PostgreSQL. Datos sintéticos con identificadores aleatorios (la base de
// pruebas se comparte con otros ficheros y crece).
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { HoursOwnerKind, HoursUsage } from "../../src/domain/catalog/catalog-repository.ts";
import type { WorkSession } from "../../src/domain/sessions/session.ts";
import type { Task } from "../../src/domain/task.ts";

export interface CatalogIds {
  readonly clientId: string;
  readonly subclientId: string;
  readonly projectId: string;
  readonly blockId: string;
  readonly budgetId: string;
}

export interface HoursUsageFixture {
  readonly usage: HoursUsage;
  // Crea en el catálogo un cliente con subcliente, proyecto (del mismo cliente), bloque y presupuesto.
  newCatalog(): Promise<CatalogIds>;
  addTask(task: Task): Promise<void>;
  // Guarda la sesión tal cual (incluidas las anuladas).
  addSession(session: WorkSession): Promise<void>;
}

const T0 = new Date("2026-11-20T09:00:00.000Z");

export function newTask(ownerId: string, links: Partial<Task> = {}): Task {
  return {
    id: randomUUID(),
    ownerId,
    title: "Tarea sintética",
    description: null,
    priority: "media",
    status: "pendiente",
    dueDate: null,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    ...links,
  };
}

export function newSession(task: Task, changes: Partial<WorkSession> = {}): WorkSession {
  return {
    id: randomUUID(),
    taskId: task.id,
    ownerId: task.ownerId,
    startedAt: T0,
    endedAt: new Date(T0.getTime() + 3_600_000),
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    ...changes,
  };
}

const KINDS: readonly [HoursOwnerKind, keyof CatalogIds][] = [
  ["cliente", "clientId"],
  ["subcliente", "subclientId"],
  ["proyecto", "projectId"],
  ["bloque", "blockId"],
  ["presupuesto", "budgetId"],
];

export function hoursUsageContract(name: string, create: () => Promise<HoursUsageFixture>): void {
  describe(`contrato de HoursUsage: ${name}`, () => {
    it("sin sesiones nada tiene horas", async () => {
      const f = await create();
      const ids = await f.newCatalog();
      await f.addTask(newTask(randomUUID(), ids));
      for (const [kind, key] of KINDS) expect(await f.usage.hasHours(kind, ids[key])).toBe(false);
    });

    it("una sesión en una tarea vinculada da horas a su cliente, subcliente, proyecto, bloque y presupuesto", async () => {
      const f = await create();
      const ids = await f.newCatalog();
      const task = newTask(randomUUID(), ids);
      await f.addTask(task);
      await f.addSession(newSession(task));
      for (const [kind, key] of KINDS) expect(await f.usage.hasHours(kind, ids[key])).toBe(true);
    });

    it("no mezcla tipos ni ids: un id desconocido o de otro tipo no tiene horas", async () => {
      const f = await create();
      const ids = await f.newCatalog();
      const task = newTask(randomUUID(), ids);
      await f.addTask(task);
      await f.addSession(newSession(task));
      expect(await f.usage.hasHours("cliente", randomUUID())).toBe(false);
      expect(await f.usage.hasHours("presupuesto", ids.clientId)).toBe(false);
      expect(await f.usage.hasHours("bloque", ids.projectId)).toBe(false);
    });

    it("una sesión anulada no cuenta", async () => {
      const f = await create();
      const ids = await f.newCatalog();
      const task = newTask(randomUUID(), ids);
      await f.addTask(task);
      await f.addSession(newSession(task, { deletedAt: T0 }));
      for (const [kind, key] of KINDS) expect(await f.usage.hasHours(kind, ids[key])).toBe(false);
    });

    it("una sesión abierta cuenta", async () => {
      const f = await create();
      const ids = await f.newCatalog();
      const task = newTask(randomUUID(), ids);
      await f.addTask(task);
      await f.addSession(newSession(task, { endedAt: null }));
      expect(await f.usage.hasHours("presupuesto", ids.budgetId)).toBe(true);
    });

    it("las horas de una tarea borrada siguen contando", async () => {
      const f = await create();
      const ids = await f.newCatalog();
      const task = newTask(randomUUID(), { ...ids, deletedAt: T0 });
      await f.addTask(task);
      await f.addSession(newSession(task));
      expect(await f.usage.hasHours("proyecto", ids.projectId)).toBe(true);
    });

    it("las horas de una tarea con un vínculo no cuentan para los vínculos que no tiene", async () => {
      const f = await create();
      const ids = await f.newCatalog();
      const task = newTask(randomUUID(), { clientId: ids.clientId });
      await f.addTask(task);
      await f.addSession(newSession(task));
      expect(await f.usage.hasHours("cliente", ids.clientId)).toBe(true);
      expect(await f.usage.hasHours("presupuesto", ids.budgetId)).toBe(false);
      expect(await f.usage.hasHours("bloque", ids.blockId)).toBe(false);
    });
  });
}
