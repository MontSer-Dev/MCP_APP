// Parte 11, T3: repositorio de catálogos en memoria. Cumple el contrato común, incluida la atomicidad del
// cambio con su auditoría. El registro falso imita el CHECK de PostgreSQL (resource de como mucho 64
// caracteres) para poder forzar el fallo del segundo paso.
import { randomUUID } from "node:crypto";
import type { AuditChangeLog } from "../../src/domain/audit-changes.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryCatalogRepository } from "../../src/persistence/in-memory-catalog-repository.ts";
import { catalogRepositoryContract } from "./catalog-repository-contract.ts";

catalogRepositoryContract(() => {
  const memoria = new InMemoryAuditChanges();
  const log: AuditChangeLog = {
    record: (event) =>
      (event.resource?.length ?? 0) > 64
        ? Promise.reject(new Error("auditoría rechazada"))
        : memoria.record(event),
  };
  return Promise.resolve({
    repository: new InMemoryCatalogRepository(log),
    userId: randomUUID(),
    auditOf: (actor) => Promise.resolve(memoria.events().filter((e) => e.actor === actor)),
    eventoQueFalla: (base) => ({ ...base, resource: "x".repeat(65) }),
  });
});
