// Batería de contrato contra el repositorio en memoria.
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { describeTaskRepositoryContract } from "./task-repository-contract.ts";

describeTaskRepositoryContract("en memoria", () => Promise.resolve(new InMemoryTaskRepository()));
