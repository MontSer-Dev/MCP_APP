// Auditoría en memoria (Parte 6, C9; decisión de L17): la usa el servidor hasta que la Parte 8 conecte
// PostgreSQL, como el repositorio de tareas (D-2 de la Parte 4). Se pierde al reiniciar. Para no crecer sin
// límite guarda como mucho las `capacity` entradas más recientes.
import type { AuditEvent, AuditLog } from "../domain/audit-log.ts";

export const IN_MEMORY_AUDIT_CAPACITY = 10_000;

export class InMemoryAuditLog implements AuditLog {
  readonly #entradas: AuditEvent[] = [];

  constructor(private readonly capacity: number = IN_MEMORY_AUDIT_CAPACITY) {}

  record(event: AuditEvent): Promise<void> {
    this.#entradas.push(event);
    if (this.#entradas.length > this.capacity) this.#entradas.shift();
    return Promise.resolve();
  }

  events(): readonly AuditEvent[] {
    return [...this.#entradas];
  }
}
