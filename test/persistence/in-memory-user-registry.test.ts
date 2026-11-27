// Cierre de la Parte 13: registro de usuarios en memoria. Cumple el contrato común.
import { InMemoryUserRegistry } from "../../src/persistence/in-memory-user-registry.ts";
import { userRegistryContract } from "./user-registry-contract.ts";

userRegistryContract(() => Promise.resolve(new InMemoryUserRegistry()));
