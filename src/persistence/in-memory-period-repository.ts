// Repositorio de periodos en memoria (Parte 10, T5): se usa hasta conectar PostgreSQL, como el resto de
// repositorios en memoria. Se pierde al reiniciar. Un mes sin registro está abierto.
import type { AuditChangeLog, ChangeEvent } from "../domain/audit-changes.ts";
import type {
  PeriodChange,
  PeriodRepository,
  PeriodState,
  SessionClosure,
} from "../domain/period.ts";
import type { InMemorySessionRepository } from "./in-memory-session-repository.ts";
import { InMemoryAuditChanges } from "./in-memory-audit-changes.ts";

export class InMemoryPeriodRepository implements PeriodRepository {
  readonly #states = new Map<string, PeriodState>();
  readonly #audit: AuditChangeLog;

  // `audit` es donde `setStateAudited` deja su registro (S9). Sin él, uno propio que nadie más lee: para que
  // el servidor lo vea, se pasa el mismo registro que usa el resto (create-persistence.ts).
  // `sessions` es donde se cierran las sesiones abiertas al cerrar un mes (Parte 12, B2); sin él no hay sesiones.
  readonly #sessions: Pick<
    InMemorySessionRepository,
    "closeOpenStartedBetween" | "restoreOpen"
  > | null;

  constructor(
    audit: AuditChangeLog = new InMemoryAuditChanges(),
    sessions: Pick<
      InMemorySessionRepository,
      "closeOpenStartedBetween" | "restoreOpen"
    > | null = null,
  ) {
    this.#audit = audit;
    this.#sessions = sessions;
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

  // Parte 12, B2: el cierre del mes, el de las sesiones y sus auditorías juntos. Si algo falla, el mes y las
  // sesiones vuelven a su estado anterior y el error se propaga (el registro en memoria solo se puede añadir).
  async closeMonthAudited(
    change: PeriodChange,
    event: ChangeEvent,
    closure: SessionClosure,
  ): Promise<number> {
    const previous = this.#states.get(change.month);
    this.#states.set(change.month, change.state);
    const closed =
      (await this.#sessions?.closeOpenStartedBetween(
        closure.startsFrom,
        closure.startsBefore,
        closure.endedAt,
        change.changedAt,
      )) ?? [];
    try {
      await this.#audit.record(event);
      for (const id of closed) await this.#audit.record(closure.eventFor(id));
    } catch (error) {
      if (previous === undefined) this.#states.delete(change.month);
      else this.#states.set(change.month, previous);
      this.#sessions?.restoreOpen(closed, change.changedAt);
      throw error;
    }
    return closed.length;
  }
}
