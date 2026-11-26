// Parte 10, T5: repositorio de periodos en memoria. Cumple el contrato común y, con S9, el del cambio de mes
// junto a su auditoría en una sola operación. El registro falso imita el CHECK de PostgreSQL (resource de
// como mucho 64 caracteres) para poder forzar el fallo del segundo paso.
import { randomUUID } from "node:crypto";
import type { AuditChangeLog } from "../../src/domain/audit-changes.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryPeriodRepository } from "../../src/persistence/in-memory-period-repository.ts";
import {
  auditedPeriodRepositoryContract,
  periodRepositoryContract,
} from "./period-repository-contract.ts";

periodRepositoryContract(() =>
  Promise.resolve({ repository: new InMemoryPeriodRepository(), userId: randomUUID() }),
);

auditedPeriodRepositoryContract(() => {
  const memoria = new InMemoryAuditChanges();
  const log: AuditChangeLog = {
    record: (event) =>
      (event.resource?.length ?? 0) > 64
        ? Promise.reject(new Error("auditoría rechazada"))
        : memoria.record(event),
  };
  return Promise.resolve({
    repository: new InMemoryPeriodRepository(log),
    userId: randomUUID(),
    auditOf: (actor) => Promise.resolve(memoria.events().filter((e) => e.actor === actor)),
    eventoQueFalla: (base) => ({ ...base, resource: "x".repeat(65) }),
  });
});
