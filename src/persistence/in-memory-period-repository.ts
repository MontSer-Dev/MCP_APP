// Repositorio de periodos en memoria (Parte 10, T5): se usa hasta conectar PostgreSQL, como el resto de
// repositorios en memoria. Se pierde al reiniciar. Un mes sin registro está abierto.
import type { AuditChangeLog, ChangeEvent } from "../domain/audit-changes.ts";
import type { PeriodChange, PeriodRepository, PeriodState } from "../domain/period.ts";
import { InMemoryAuditChanges } from "./in-memory-audit-changes.ts";

export class InMemoryPeriodRepository implements PeriodRepository {
  readonly #states = new Map<string, PeriodState>();
  readonly #audit: AuditChangeLog;

  // `audit` es donde `setStateAudited` deja su registro (S9). Sin él, uno propio que nadie más lee: para que
  // el servidor lo vea, se pasa el mismo registro que usa el resto (create-persistence.ts).
  constructor(audit: AuditChangeLog = new InMemoryAuditChanges()) {
    this.#audit = audit;
  }

  getState(month: string): Promise<PeriodState> {
    return Promise.resolve(this.#states.get(month) ?? "abierto");
  }

  setState(change: PeriodChange): Promise<void> {
    this.#states.set(change.month, change.state);
    return Promise.resolve();
  }

  // S9: cambio y auditoría juntos. Si el registro falla, el mes vuelve a su estado anterior (la
  // «transacción» en memoria) y el error se propaga.
  async setStateAudited(change: PeriodChange, event: ChangeEvent): Promise<void> {
    const previous = this.#states.get(change.month);
    this.#states.set(change.month, change.state);
    try {
      await this.#audit.record(event);
    } catch (error) {
      if (previous === undefined) this.#states.delete(change.month);
      else this.#states.set(change.month, previous);
      throw error;
    }
  }
}
