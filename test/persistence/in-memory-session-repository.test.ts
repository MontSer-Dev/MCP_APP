// Parte 12, T2 y T7: repositorio de sesiones en memoria. Cumple el contrato común. El registro de auditoría
// falso imita el CHECK de PostgreSQL (resource de como mucho 64 caracteres) para forzar el fallo del segundo paso.
import { randomUUID } from "node:crypto";
import type { AuditChangeLog } from "../../src/domain/audit-changes.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemorySessionRepository } from "../../src/persistence/in-memory-session-repository.ts";
import { sessionRepositoryContract } from "./session-repository-contract.ts";

sessionRepositoryContract(() => {
  const memoria = new InMemoryAuditChanges();
  const log: AuditChangeLog = {
    record: (event) =>
      (event.resource?.length ?? 0) > 64
        ? Promise.reject(new Error("auditoría rechazada"))
        : memoria.record(event),
  };
  return Promise.resolve({
    repository: new InMemorySessionRepository(log),
    newTaskId: () => Promise.resolve(randomUUID()),
    auditOf: (actor) => Promise.resolve(memoria.events().filter((e) => e.actor === actor)),
    eventoQueFalla: (base) => ({ ...base, resource: "x".repeat(65) }),
  });
});
