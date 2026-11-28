// Registro de usuarios en memoria (pruebas y desarrollo). Misma regla que el de PostgreSQL: el alias de un técnico
// es TEC- y un número creciente de al menos cuatro cifras, y no cambia una vez asignado.
import type { RegisteredUser, UserKind, UserRegistry } from "../domain/user-registry.ts";

export class InMemoryUserRegistry implements UserRegistry {
  readonly #aliases = new Map<string, string | null>();
  #last = 0;

  ensure(tecnicoId: string, kind: UserKind): Promise<RegisteredUser> {
    const known = this.#aliases.get(tecnicoId);
    if (known === undefined || (known === null && kind === "tecnico")) {
      this.#last += 1;
      this.#aliases.set(
        tecnicoId,
        kind === "tecnico" ? `TEC-${String(this.#last).padStart(4, "0")}` : null,
      );
      if (kind !== "tecnico") this.#last -= 1;
    }
    return Promise.resolve({ alias: this.#aliases.get(tecnicoId) ?? null });
  }
}
