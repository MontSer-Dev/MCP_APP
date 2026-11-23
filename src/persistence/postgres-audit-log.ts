// Adaptador PostgreSQL de la auditoría (Parte 6, C9; decisión de L17). Consultas parametrizadas sobre
// app.audit_events (migración 003), una tabla de solo inserción. Lo conecta la Parte 8; hasta entonces el
// servidor usa el adaptador en memoria.
import type pg from "pg";
import type { AuditEvent, AuditLog } from "../domain/audit-log.ts";

const INSERT = `INSERT INTO app.audit_events
  (occurred_at, subject, action, tool, resource, result, code, correlation)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`;

export class PostgresAuditLog implements AuditLog {
  constructor(private readonly pool: pg.Pool) {}

  async record(event: AuditEvent): Promise<void> {
    await this.pool.query(INSERT, [
      event.occurredAt,
      event.subject,
      event.action,
      event.tool,
      event.resource,
      event.result,
      event.code,
      event.correlation,
    ]);
  }

  // Controles de retención (refuerzo V4): borra las entradas anteriores a `cutoff`, que debe estar en el
  // pasado. Devuelve cuántas ha borrado. Solo funciona con el pool del dueño del esquema: el rol de la
  // aplicación no puede ejecutar la purga (Parte 8, A4; migración 004).
  async purgeBefore(cutoff: Date): Promise<number> {
    const { rows } = await this.pool.query<{ borradas: string }>(
      "SELECT app.purge_audit_events($1) AS borradas",
      [cutoff],
    );
    return Number(rows[0]?.borradas ?? 0);
  }
}
