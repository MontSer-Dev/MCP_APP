// Alias de técnico en memoria (Parte 12, D5), para las pruebas y el modo «memory». Cada técnico recibe el
// siguiente alias libre la primera vez que se le pregunta, y lo conserva (como el alias real, que es fijo).
import type { AliasDirectory } from "../domain/hours/hours-ports.ts";

export class InMemoryAliasDirectory implements AliasDirectory {
  readonly #aliases = new Map<string, string>();

  aliasesFor(technicianIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const result = new Map<string, string>();
    for (const id of technicianIds) {
      let alias = this.#aliases.get(id);
      if (alias === undefined) {
        alias = `TEC-${String(this.#aliases.size + 1).padStart(4, "0")}`;
        this.#aliases.set(id, alias);
      }
      result.set(id, alias);
    }
    return Promise.resolve(result);
  }
}
