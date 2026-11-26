// Nombres visibles de técnicos en memoria (Parte 13, D3), para las pruebas y el modo «memory». Un técnico sin
// nombre registrado no aparece en el resultado.
import type { DisplayNameDirectory } from "../domain/monthly-report/report-ports.ts";

export class InMemoryDisplayNames implements DisplayNameDirectory {
  readonly #names = new Map<string, string>();

  // Registra (o cambia) el nombre visible de un técnico.
  set(technicianId: string, displayName: string): void {
    this.#names.set(technicianId, displayName);
  }

  displayNamesFor(technicianIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const result = new Map<string, string>();
    for (const id of technicianIds) {
      const name = this.#names.get(id);
      if (name !== undefined) result.set(id, name);
    }
    return Promise.resolve(result);
  }
}
