// Contrato común del repositorio de periodos de mes (Parte 10, T5; D11): estado `abierto`/`cerrado` por mes.
// Lo cumplen la versión en memoria y la de PostgreSQL. Datos sintéticos. Cada prueba usa un mes propio
// (año aleatorio lejano) porque en PostgreSQL las filas no se limpian entre pruebas.
import { randomInt } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { ChangeEvent } from "../../src/domain/audit-changes.ts";
import type { PeriodRepository } from "../../src/domain/period.ts";

export interface PeriodRepositoryFixture {
  readonly repository: PeriodRepository;
  // Identificador interno de un usuario que existe para el adaptador (en PostgreSQL, con fila en app.users).
  readonly userId: string;
}

function uniqueMonth(): string {
  const year = randomInt(4000, 9000);
  const month = String(randomInt(1, 13)).padStart(2, "0");
  return `${String(year)}-${month}-01`;
}

export function periodRepositoryContract(nuevo: () => Promise<PeriodRepositoryFixture>) {
  describe("contrato del repositorio de periodos", () => {
    it("un mes sin fila está abierto", async () => {
      const { repository } = await nuevo();

      expect(await repository.getState(uniqueMonth())).toBe("abierto");
    });

    it("cerrar un mes lo deja cerrado", async () => {
      const { repository, userId } = await nuevo();
      const month = uniqueMonth();

      await repository.setState({
        month,
        state: "cerrado",
        changedBy: userId,
        changedAt: new Date("2026-12-01T09:00:00.000Z"),
      });

      expect(await repository.getState(month)).toBe("cerrado");
    });

    it("reabrir un mes cerrado lo deja abierto", async () => {
      const { repository, userId } = await nuevo();
      const month = uniqueMonth();
      const cambio = { month, changedBy: userId, changedAt: new Date("2026-12-01T09:00:00.000Z") };
      await repository.setState({ ...cambio, state: "cerrado" });

      await repository.setState({ ...cambio, state: "abierto" });

      expect(await repository.getState(month)).toBe("abierto");
    });

    it("fijar el mismo estado dos veces no falla (upsert)", async () => {
      const { repository, userId } = await nuevo();
      const month = uniqueMonth();
      const cambio = { month, changedBy: userId, changedAt: new Date("2026-12-01T09:00:00.000Z") };

      await repository.setState({ ...cambio, state: "cerrado" });
      await repository.setState({ ...cambio, state: "cerrado" });

      expect(await repository.getState(month)).toBe("cerrado");
    });

    it("el estado de un mes no afecta a otro", async () => {
      const { repository, userId } = await nuevo();
      await repository.setState({
        month: "4100-03-01",
        state: "cerrado",
        changedBy: userId,
        changedAt: new Date("2026-12-01T09:00:00.000Z"),
      });

      expect(await repository.getState("4100-04-01")).toBe("abierto");
    });
  });
}

// Contrato del cambio de estado del mes con su auditoría en una sola operación (S9, L18). El
// `eventoQueFalla` es un evento que la auditoría rechaza (en PostgreSQL, un `resource` de más de 64
// caracteres viola un CHECK de app.audit_changes) y fuerza el fallo del segundo paso.
export interface AuditedPeriodFixture extends PeriodRepositoryFixture {
  // Entradas de auditoría del actor, en orden de inserción.
  readonly auditOf: (actor: string) => Promise<readonly ChangeEvent[]>;
  readonly eventoQueFalla: (base: ChangeEvent) => ChangeEvent;
}

export function auditedPeriodRepositoryContract(nuevo: () => Promise<AuditedPeriodFixture>) {
  describe("contrato del cambio de mes y su auditoría en una transacción", () => {
    const changedAt = new Date("2026-12-01T09:00:00.000Z");
    const eventoDe = (
      userId: string,
      month: string,
      state: "abierto" | "cerrado",
    ): ChangeEvent => ({
      occurredAt: changedAt,
      actor: userId,
      action: state === "cerrado" ? "cerrar_mes" : "reabrir_mes",
      resourceType: "periodo",
      resource: month,
      before: { state: state === "cerrado" ? "abierto" : "cerrado" },
      after: { state },
      reason: null,
      correlation: null,
    });

    it("cierra el mes y deja exactamente una entrada con antes y después", async () => {
      const { repository, userId, auditOf } = await nuevo();
      const month = uniqueMonth();
      const evento = eventoDe(userId, month, "cerrado");

      await repository.setStateAudited(
        { month, state: "cerrado", changedBy: userId, changedAt },
        evento,
      );

      expect(await repository.getState(month)).toBe("cerrado");
      expect(await auditOf(userId)).toEqual([evento]);
    });

    it("si la auditoría falla al cerrar, el mes sigue abierto, sin entrada, y el error se propaga", async () => {
      const { repository, userId, auditOf, eventoQueFalla } = await nuevo();
      const month = uniqueMonth();

      await expect(
        repository.setStateAudited(
          { month, state: "cerrado", changedBy: userId, changedAt },
          eventoQueFalla(eventoDe(userId, month, "cerrado")),
        ),
      ).rejects.toThrow();

      expect(await repository.getState(month)).toBe("abierto");
      expect(await auditOf(userId)).toEqual([]);
    });

    it("si la auditoría falla al reabrir, el mes sigue cerrado y solo queda la entrada del cierre", async () => {
      const { repository, userId, auditOf, eventoQueFalla } = await nuevo();
      const month = uniqueMonth();
      const cierre = eventoDe(userId, month, "cerrado");
      await repository.setStateAudited(
        { month, state: "cerrado", changedBy: userId, changedAt },
        cierre,
      );

      await expect(
        repository.setStateAudited(
          { month, state: "abierto", changedBy: userId, changedAt },
          eventoQueFalla(eventoDe(userId, month, "abierto")),
        ),
      ).rejects.toThrow();

      expect(await repository.getState(month)).toBe("cerrado");
      expect(await auditOf(userId)).toEqual([cierre]);
    });
  });
}
