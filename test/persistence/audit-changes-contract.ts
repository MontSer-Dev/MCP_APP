// Contrato común de la auditoría de cambios (Parte 10, T6; S4): lo cumplen el adaptador en memoria y el de
// PostgreSQL. Solo inserción: el puerto no tiene operaciones de modificar ni borrar. Datos sintéticos.
import type pg from "pg";
import { describe, expect, it } from "vitest";
import type { AuditChangeLog, ChangeEvent } from "../../src/domain/audit-changes.ts";

export interface AuditChangesHarness {
  readonly log: AuditChangeLog;
  // Entradas guardadas del actor, en orden de inserción (lectura solo para pruebas).
  readonly readBy: (actor: string) => Promise<readonly ChangeEvent[]>;
}

interface AuditRow {
  occurred_at: Date;
  actor: string;
  action: ChangeEvent["action"];
  resource_type: ChangeEvent["resourceType"];
  resource: string | null;
  before: ChangeEvent["before"];
  after: ChangeEvent["after"];
  reason: string | null;
  correlation: string | null;
}

// Lectura para pruebas de PostgreSQL: las entradas del actor, en orden de inserción.
export async function readAuditBy(
  pool: Pick<pg.Pool, "query">,
  actor: string,
): Promise<readonly ChangeEvent[]> {
  const { rows } = await pool.query<AuditRow>(
    `SELECT occurred_at, actor, action, resource_type, resource, before, after, reason, correlation
       FROM app.audit_changes WHERE actor = $1 ORDER BY id`,
    [actor],
  );
  return rows.map((row) => ({
    occurredAt: row.occurred_at,
    actor: row.actor,
    action: row.action,
    resourceType: row.resource_type,
    resource: row.resource,
    before: row.before,
    after: row.after,
    reason: row.reason,
    correlation: row.correlation,
  }));
}

export const newActor = (): string => crypto.randomUUID();

export function auditChangeEvent(actor: string, extra: Partial<ChangeEvent> = {}): ChangeEvent {
  return {
    occurredAt: new Date("2026-11-26T10:00:00.000Z"),
    actor,
    action: "corregir",
    resourceType: "tarea",
    resource: crypto.randomUUID(),
    before: { title: "Antes", priority: "media" },
    after: { title: "Después", priority: "alta" },
    reason: null,
    correlation: null,
    ...extra,
  };
}

export function auditChangesContract(
  nuevo: () => AuditChangesHarness | Promise<AuditChangesHarness>,
) {
  describe("contrato de la auditoría de cambios", () => {
    it("guarda la entrada con todos sus campos, incluidos valor anterior y nuevo", async () => {
      const { log, readBy } = await nuevo();
      const actor = newActor();
      const entrada = auditChangeEvent(actor, { correlation: crypto.randomUUID() });

      await log.record(entrada);

      expect(await readBy(actor)).toEqual([entrada]);
    });

    it("guarda la consulta de detalle con su motivo y sin valores", async () => {
      const { log, readBy } = await nuevo();
      const actor = newActor();
      const entrada = auditChangeEvent(actor, {
        action: "consultar_detalle",
        resourceType: "consulta",
        resource: null,
        before: null,
        after: null,
        reason: "Revisión trimestral de carga",
      });

      await log.record(entrada);

      expect(await readBy(actor)).toEqual([entrada]);
    });

    it("conserva el orden de inserción", async () => {
      const { log, readBy } = await nuevo();
      const actor = newActor();
      const primera = auditChangeEvent(actor, { resource: "uno" });
      const segunda = auditChangeEvent(actor, { resource: "dos" });

      await log.record(primera);
      await log.record(segunda);

      expect((await readBy(actor)).map((e) => e.resource)).toEqual(["uno", "dos"]);
    });

    it("no se ve alterada si quien la creó modifica después su objeto", async () => {
      const { log, readBy } = await nuevo();
      const actor = newActor();
      const before: Record<string, string> = { title: "Antes" };
      await log.record(auditChangeEvent(actor, { before }));

      before["title"] = "Manipulado";

      expect((await readBy(actor))[0]?.before).toEqual({ title: "Antes" });
    });

    it("el puerto no ofrece operaciones de modificar ni borrar", async () => {
      const { log } = await nuevo();

      expect(Object.getOwnPropertyNames(Object.getPrototypeOf(log)).sort()).not.toEqual(
        expect.arrayContaining(["update", "delete"]),
      );
      expect("update" in log).toBe(false);
      expect("delete" in log).toBe(false);
    });
  });
}
