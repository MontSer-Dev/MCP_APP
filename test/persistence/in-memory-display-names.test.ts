// Parte 13 (D3): directorio de nombres visibles en memoria. Cumple el contrato común.
import { InMemoryDisplayNames } from "../../src/persistence/in-memory-display-names.ts";
import { displayNamesContract } from "./display-names-contract.ts";

displayNamesContract("en memoria", () => {
  const directory = new InMemoryDisplayNames();
  return Promise.resolve({
    directory,
    addUser: (id, displayName) => {
      if (displayName !== null) directory.set(id, displayName);
      return Promise.resolve();
    },
  });
});
