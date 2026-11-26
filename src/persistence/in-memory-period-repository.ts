// Repositorio de periodos en memoria (Parte 10, T5): se usa hasta conectar PostgreSQL, como el resto de
// repositorios en memoria. Se pierde al reiniciar. Un mes sin registro está abierto.
import type { PeriodChange, PeriodRepository, PeriodState } from "../domain/period.ts";

export class InMemoryPeriodRepository implements PeriodRepository {
  readonly #states = new Map<string, PeriodState>();

  getState(month: string): Promise<PeriodState> {
    return Promise.resolve(this.#states.get(month) ?? "abierto");
  }

  setState(change: PeriodChange): Promise<void> {
    this.#states.set(change.month, change.state);
    return Promise.resolve();
  }
}
