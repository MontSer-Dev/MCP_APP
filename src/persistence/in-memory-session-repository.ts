// Repositorio de sesiones de trabajo en memoria, para pruebas rápidas (Parte 12). Implementa el mismo puerto
// que el repositorio PostgreSQL y debe pasar la misma batería de pruebas (contrato).
import type { AuditChangeLog, ChangeEvent } from "../domain/audit-changes.ts";
import { exceedsSimultaneous, type WorkSession } from "../domain/sessions/session.ts";
import type {
  CorrectResult,
  SessionRepository,
  StartResult,
} from "../domain/sessions/session-repository.ts";
import { InMemoryAuditChanges } from "./in-memory-audit-changes.ts";

const byStartThenId = (a: WorkSession, b: WorkSession): number =>
  a.startedAt.getTime() - b.startedAt.getTime() || a.id.localeCompare(b.id);

export class InMemorySessionRepository implements SessionRepository {
  readonly #sessions = new Map<string, WorkSession>();
  readonly #audit: AuditChangeLog;

  // `audit` es donde las operaciones auditadas dejan su registro. Sin él, uno propio que nadie más lee.
  constructor(audit: AuditChangeLog = new InMemoryAuditChanges()) {
    this.#audit = audit;
  }

  // Copia del estado actual, para el HoursUsage y el directorio de técnicos en memoria (Parte 12).
  snapshot(): readonly WorkSession[] {
    return [...this.#sessions.values()];
  }

  #active(ownerId: string): WorkSession[] {
    return [...this.#sessions.values()].filter(
      (s) => s.ownerId === ownerId && s.deletedAt === null,
    );
  }

  // En memoria contar e insertar ya es atómico: JavaScript ejecuta este método sin interrupciones.
  startWithinLimit(session: WorkSession, max: number): Promise<StartResult> {
    const open = this.#active(session.ownerId).filter((s) => s.endedAt === null);
    const existing = open.find((s) => s.taskId === session.taskId);
    if (existing !== undefined) return Promise.resolve({ kind: "existing", session: existing });
    if (open.length >= max) return Promise.resolve({ kind: "limit" });
    this.#sessions.set(session.id, session);
    return Promise.resolve({ kind: "started", session });
  }

  findActiveById(id: string, ownerId: string): Promise<WorkSession | null> {
    const session = this.#sessions.get(id);
    return Promise.resolve(
      session?.ownerId === ownerId && session.deletedAt === null ? session : null,
    );
  }

  findOpenByTask(taskId: string, ownerId: string): Promise<WorkSession | null> {
    const found = this.#active(ownerId).find((s) => s.taskId === taskId && s.endedAt === null);
    return Promise.resolve(found ?? null);
  }

  taskIdsWithSessions(ownerId: string, taskIds: readonly string[]): Promise<ReadonlySet<string>> {
    const wanted = new Set(taskIds);
    return Promise.resolve(
      new Set(
        this.#active(ownerId)
          .map((s) => s.taskId)
          .filter((id) => wanted.has(id)),
      ),
    );
  }

  findOpenByOwner(ownerId: string): Promise<readonly WorkSession[]> {
    return Promise.resolve(
      this.#active(ownerId)
        .filter((s) => s.endedAt === null)
        .sort(byStartThenId),
    );
  }

  findByOwnerBetween(ownerId: string, from: Date, to: Date): Promise<readonly WorkSession[]> {
    return Promise.resolve(
      this.#active(ownerId)
        .filter(
          (s) =>
            s.startedAt.getTime() < to.getTime() &&
            (s.endedAt === null || s.endedAt.getTime() > from.getTime()),
        )
        .sort(byStartThenId),
    );
  }

  // Cierre de mes (Parte 12, B2): ver el puerto. Los intervalos son [from, before).
  closeOpenStartedBetween(
    from: Date,
    before: Date,
    endedAt: Date,
    updatedAt: Date,
  ): Promise<readonly string[]> {
    const closed: string[] = [];
    for (const s of [...this.#sessions.values()]) {
      const started = s.startedAt.getTime();
      if (
        s.deletedAt !== null ||
        s.endedAt !== null ||
        started < from.getTime() ||
        started >= before.getTime() ||
        started >= endedAt.getTime()
      ) {
        continue;
      }
      this.#sessions.set(s.id, { ...s, endedAt, updatedAt });
      closed.push(s.id);
    }
    return Promise.resolve(closed.sort());
  }

  // Deshace un cierre de mes que no se pudo completar (la «transacción» en memoria): vuelve a abrir esas
  // sesiones. Solo lo usa el repositorio de periodos si falla la auditoría.
  restoreOpen(ids: readonly string[], updatedAt: Date): void {
    for (const id of ids) {
      const s = this.#sessions.get(id);
      if (s !== undefined) this.#sessions.set(id, { ...s, endedAt: null, updatedAt });
    }
  }

  close(session: WorkSession): Promise<boolean> {
    const stored = this.#sessions.get(session.id);
    if (
      stored?.ownerId !== session.ownerId ||
      stored.deletedAt !== null ||
      stored.endedAt !== null
    ) {
      return Promise.resolve(false);
    }
    this.#sessions.set(session.id, session);
    return Promise.resolve(true);
  }

  // Cambio y auditoría juntos: si el registro falla se deshace el cambio y el error se propaga (la
  // «transacción» en memoria).
  async correctWithinLimit(
    session: WorkSession,
    event: ChangeEvent,
    max: number,
  ): Promise<CorrectResult> {
    const stored = this.#sessions.get(session.id);
    if (stored?.ownerId !== session.ownerId || stored.deletedAt !== null) return "not_found";
    if (exceedsSimultaneous(session, this.#active(session.ownerId), max)) return "limit";
    await this.#saveWithAudit(stored, session, event);
    return "applied";
  }

  async deleteAudited(session: WorkSession, event: ChangeEvent): Promise<boolean> {
    const stored = this.#sessions.get(session.id);
    if (stored?.ownerId !== session.ownerId || stored.deletedAt !== null) return false;
    await this.#saveWithAudit(stored, session, event);
    return true;
  }

  async #saveWithAudit(
    stored: WorkSession,
    session: WorkSession,
    event: ChangeEvent,
  ): Promise<void> {
    this.#sessions.set(session.id, session);
    try {
      await this.#audit.record(event);
    } catch (error) {
      if (this.#sessions.get(session.id) === session) this.#sessions.set(session.id, stored);
      throw error;
    }
  }
}
