// Parte 10, T6: auditoría de cambios en memoria (hasta que se conecte PostgreSQL). Cumple el contrato común
// y, como la auditoría en memoria de la Parte 6, no crece sin límite.
import { describe, expect, it } from "vitest";
import {
  IN_MEMORY_AUDIT_CHANGES_CAPACITY,
  InMemoryAuditChanges,
} from "../../src/persistence/in-memory-audit-changes.ts";
import { auditChangeEvent, auditChangesContract, newActor } from "./audit-changes-contract.ts";

auditChangesContract(() => {
  const log = new InMemoryAuditChanges();
  return { log, readBy: (actor) => Promise.resolve(log.events().filter((e) => e.actor === actor)) };
});

describe("auditoría de cambios en memoria", () => {
  it("conserva las entradas más recientes hasta su capacidad", async () => {
    const log = new InMemoryAuditChanges(2);
    const actor = newActor();
    for (const resource of ["a", "b", "c"]) await log.record(auditChangeEvent(actor, { resource }));

    expect(log.events().map((e) => e.resource)).toEqual(["b", "c"]);
  });

  it("la capacidad por defecto es 10.000", () => {
    expect(IN_MEMORY_AUDIT_CHANGES_CAPACITY).toBe(10_000);
  });
});
