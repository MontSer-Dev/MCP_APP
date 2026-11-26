// Adaptador PostgreSQL de la auditoría de cambios (Parte 10, T6). INSERT parametrizado sobre
// app.audit_changes (migración 006), una tabla de solo inserción. Este adaptador no ofrece ninguna operación
// de modificar ni de borrar.
import type pg from "pg";
import type { AuditChangeLog, ChangeEvent } from "../domain/audit-changes.ts";

const INSERT = `INSERT INTO app.audit_changes
  (occurred_at, actor, action, resource_type, resource, before, after, reason, correlation)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`;

const toJson = (values: ChangeEvent["before"]): string | null =>
  values === null ? null : JSON.stringify(values);

export class PostgresAuditChanges implements AuditChangeLog {
  constructor(private readonly pool: pg.Pool) {}

  async record(event: ChangeEvent): Promise<void> {
    await this.pool.query(INSERT, [
      event.occurredAt,
      event.actor,
      event.action,
      event.resourceType,
      event.resource,
      toJson(event.before),
      toJson(event.after),
      event.reason,
      event.correlation,
    ]);
  }
}
