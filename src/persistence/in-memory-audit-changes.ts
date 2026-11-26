// Auditoría de cambios en memoria (Parte 10, T6): la usa el servidor hasta que se conecte PostgreSQL, como la
// auditoría de la Parte 6. Se pierde al reiniciar. Guarda como mucho las `capacity` entradas más recientes.
// Solo inserción: las entradas se guardan como copias, así que quien las creó no puede alterarlas después.
import type { AuditChangeLog, ChangeEvent } from "../domain/audit-changes.ts";

export const IN_MEMORY_AUDIT_CHANGES_CAPACITY = 10_000;

const copyValues = (values: ChangeEvent["before"]): ChangeEvent["before"] =>
  values === null ? null : { ...values };

export class InMemoryAuditChanges implements AuditChangeLog {
  readonly #entries: ChangeEvent[] = [];

  constructor(private readonly capacity: number = IN_MEMORY_AUDIT_CHANGES_CAPACITY) {}

  record(event: ChangeEvent): Promise<void> {
    this.#entries.push({
      ...event,
      occurredAt: new Date(event.occurredAt),
      before: copyValues(event.before),
      after: copyValues(event.after),
    });
    if (this.#entries.length > this.capacity) this.#entries.shift();
    return Promise.resolve();
  }

  // Lectura para pruebas.
  events(): readonly ChangeEvent[] {
    return [...this.#entries];
  }
}
