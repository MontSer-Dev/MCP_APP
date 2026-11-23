// Parte 6, C9: la auditoría en memoria (servidor hasta la Parte 8) no crece sin límite: guarda las entradas
// más recientes hasta su capacidad (10.000 por defecto).
import { describe, expect, it } from "vitest";
import type { AuditEvent } from "../../src/domain/audit-log.ts";
import {
  IN_MEMORY_AUDIT_CAPACITY,
  InMemoryAuditLog,
} from "../../src/persistence/in-memory-audit-log.ts";

const evento = (n: number): AuditEvent => ({
  occurredAt: new Date(n),
  subject: null,
  action: "crear",
  tool: "crear_tarea",
  resource: null,
  result: "correcto",
  code: null,
  correlation: null,
});

describe("auditoría en memoria", () => {
  it("conserva las entradas más recientes hasta su capacidad", async () => {
    const audit = new InMemoryAuditLog(3);
    for (let n = 1; n <= 5; n += 1) await audit.record(evento(n));

    expect(audit.events().map((e) => e.occurredAt.getTime())).toEqual([3, 4, 5]);
  });

  it("la capacidad por defecto es 10.000", () => {
    expect(IN_MEMORY_AUDIT_CAPACITY).toBe(10_000);
  });
});
