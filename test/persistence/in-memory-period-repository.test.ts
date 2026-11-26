// Parte 10, T5: repositorio de periodos en memoria. Cumple el contrato común.
import { randomUUID } from "node:crypto";
import { InMemoryPeriodRepository } from "../../src/persistence/in-memory-period-repository.ts";
import { periodRepositoryContract } from "./period-repository-contract.ts";

periodRepositoryContract(() =>
  Promise.resolve({ repository: new InMemoryPeriodRepository(), userId: randomUUID() }),
);
