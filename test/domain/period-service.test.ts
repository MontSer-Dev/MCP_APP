// Parte 10, T5 (S2, S4; D11): cierre y reapertura de mes. Solo Administración cierra y reabre; cada cambio
// queda auditado con valor anterior y nuevo. Se usa la política real (`authorize`, importada solo desde la
// prueba: el dominio no importa src/security/) y una auditoría falsa en memoria. Datos sintéticos.
import { describe, expect, it } from "vitest";
import type { Role } from "../../src/domain/authorization.ts";
import type { AuditChangeLog, ChangeEvent } from "../../src/domain/audit-changes.ts";
import { DomainError } from "../../src/domain/errors.ts";
import { monthOf, PeriodStateError } from "../../src/domain/period.ts";
import { createPeriodService } from "../../src/domain/period-service.ts";
import { InMemoryPeriodRepository } from "../../src/persistence/in-memory-period-repository.ts";
import { authorize } from "../../src/security/authorization.ts";

const ADMIN_ID = "00000000-0000-4000-8000-000000000001";
const AHORA = new Date("2026-12-02T08:30:00.000Z");

class FakeAuditLog implements AuditChangeLog {
  readonly events: ChangeEvent[] = [];
  failWith: Error | null = null;

  record(event: ChangeEvent): Promise<void> {
    if (this.failWith !== null) return Promise.reject(this.failWith);
    this.events.push(event);
    return Promise.resolve();
  }
}

function montar() {
  const auditLog = new FakeAuditLog();
  // S9: el repositorio recibe el registro y hace el cambio y su auditoría en una sola operación.
  const repository = new InMemoryPeriodRepository(auditLog);
  const service = createPeriodService({
    authorizer: authorize,
    repository,
    now: () => AHORA,
  });
  return { repository, auditLog, service };
}

const admin = { id: ADMIN_ID, role: "administracion" as Role };

async function codigoDe(promesa: Promise<unknown>): Promise<string | undefined> {
  try {
    await promesa;
    return undefined;
  } catch (error) {
    if (error instanceof DomainError || error instanceof PeriodStateError) return error.code;
    return "otro-error";
  }
}

describe("monthOf", () => {
  it("devuelve el primer día del mes como AAAA-MM-01", () => {
    expect(monthOf(new Date("2026-11-17T10:00:00.000Z"))).toBe("2026-11-01");
  });

  // Parte 12 (H1): el mes es el de Europe/Madrid, no el de UTC. En noviembre Madrid va en UTC+1, así que el
  // límite con diciembre está a las 23:00 UTC del 30 (antes de H1 era a las 00:00 UTC del 1).
  it("calcula el mes en hora de Madrid en el borde de fin de mes", () => {
    expect(monthOf(new Date("2026-11-30T22:59:59.999Z"))).toBe("2026-11-01");
    expect(monthOf(new Date("2026-11-30T23:00:00.000Z"))).toBe("2026-12-01");
    expect(monthOf(new Date("2026-12-01T00:00:00.000Z"))).toBe("2026-12-01");
  });

  it("no depende de la zona horaria local (un instante UTC de diciembre es diciembre)", () => {
    // 2026-12-01T00:30 UTC es todavía 30 de noviembre en zonas con retraso respecto a UTC.
    expect(monthOf(new Date("2026-12-01T00:30:00.000Z"))).toBe("2026-12-01");
  });
});

describe("servicio de periodos", () => {
  it("un mes sin fila está abierto", async () => {
    const { service } = montar();

    expect(await service.isOpenFor(new Date("2026-11-15T10:00:00.000Z"))).toBe(true);
  });

  it("Administración cierra el mes y queda cerrado solo ese mes", async () => {
    const { service } = montar();

    await service.closeMonth(admin, "2026-11-01");

    expect(await service.isOpenFor(new Date("2026-11-15T10:00:00.000Z"))).toBe(false);
    expect(await service.isOpenFor(new Date("2026-12-01T00:00:00.000Z"))).toBe(true);
  });

  it("el borde de fin de mes se calcula en hora de Madrid al consultar (H1)", async () => {
    const { service } = montar();
    await service.closeMonth(admin, "2026-11-01");

    expect(await service.isOpenFor(new Date("2026-11-30T22:59:59.999Z"))).toBe(false);
    expect(await service.isOpenFor(new Date("2026-11-30T23:00:00.000Z"))).toBe(true);
    expect(await service.isOpenFor(new Date("2026-12-01T00:00:00.000Z"))).toBe(true);
  });

  it("el cierre queda auditado con antes y después, actor, recurso y fecha", async () => {
    const { service, auditLog } = montar();

    await service.closeMonth(admin, "2026-11-01");

    expect(auditLog.events).toEqual([
      {
        occurredAt: AHORA,
        actor: ADMIN_ID,
        action: "cerrar_mes",
        resourceType: "periodo",
        resource: "2026-11-01",
        before: { state: "abierto" },
        after: { state: "cerrado" },
        reason: null,
        correlation: null,
      },
    ]);
  });

  it("Administración reabre el mes y la reapertura queda auditada", async () => {
    const { service, auditLog } = montar();
    await service.closeMonth(admin, "2026-11-01");

    await service.reopenMonth(admin, "2026-11-01");

    expect(await service.isOpenFor(new Date("2026-11-15T10:00:00.000Z"))).toBe(true);
    expect(auditLog.events.at(-1)).toEqual({
      occurredAt: AHORA,
      actor: ADMIN_ID,
      action: "reabrir_mes",
      resourceType: "periodo",
      resource: "2026-11-01",
      before: { state: "cerrado" },
      after: { state: "abierto" },
      reason: null,
      correlation: null,
    });
    expect(auditLog.events).toHaveLength(2);
  });

  it("reabrir no toca datos: solo cambia el estado del periodo", async () => {
    const { service, repository } = montar();
    await service.closeMonth(admin, "2026-11-01");

    await service.reopenMonth(admin, "2026-11-01");

    // El servicio solo conoce el repositorio de periodos: el estado vuelve a abierto y nada más.
    expect(await repository.getState("2026-11-01")).toBe("abierto");
  });

  it("cerrar dos veces el mismo mes se rechaza y no audita", async () => {
    const { service, auditLog } = montar();
    await service.closeMonth(admin, "2026-11-01");

    expect(await codigoDe(service.closeMonth(admin, "2026-11-01"))).toBe("estado_sin_cambio");
    expect(auditLog.events).toHaveLength(1);
  });

  it("reabrir un mes ya abierto se rechaza y no audita", async () => {
    const { service, auditLog } = montar();

    expect(await codigoDe(service.reopenMonth(admin, "2026-11-01"))).toBe("estado_sin_cambio");
    expect(auditLog.events).toHaveLength(0);
  });

  it.each(["tecnico", "responsable", "direccion"] as const)(
    "%s no puede cerrar ni reabrir: no_autorizado, sin cambios ni auditoría",
    async (role) => {
      const { service, repository, auditLog } = montar();
      const actor = { id: ADMIN_ID, role };

      expect(await codigoDe(service.closeMonth(actor, "2026-11-01"))).toBe("no_autorizado");
      expect(await repository.getState("2026-11-01")).toBe("abierto");

      await service.closeMonth(admin, "2026-11-01");
      const eventosTrasCierre = auditLog.events.length;
      expect(await codigoDe(service.reopenMonth(actor, "2026-11-01"))).toBe("no_autorizado");
      expect(await repository.getState("2026-11-01")).toBe("cerrado");
      expect(auditLog.events).toHaveLength(eventosTrasCierre);
    },
  );

  it("un rol desconocido se deniega", async () => {
    const { service, repository } = montar();
    const actor = { id: ADMIN_ID, role: "superusuario" as unknown as Role };

    expect(await codigoDe(service.closeMonth(actor, "2026-11-01"))).toBe("no_autorizado");
    expect(await repository.getState("2026-11-01")).toBe("abierto");
  });

  it.each(["2026-11-15", "2026-13-01", "noviembre", "2026-11", ""])(
    "rechaza un mes que no es el primer día de un mes válido (%j)",
    async (month) => {
      const { service, auditLog } = montar();

      expect(await codigoDe(service.closeMonth(admin, month))).toBe("entrada_invalida");
      expect(auditLog.events).toHaveLength(0);
    },
  );

  it("S9: si falla la auditoría al cerrar, el error se ve, el mes no cambia y no queda entrada", async () => {
    const { service, repository, auditLog } = montar();
    auditLog.failWith = new Error("auditoría caída");

    await expect(service.closeMonth(admin, "2026-11-01")).rejects.toThrow("auditoría caída");

    expect(await repository.getState("2026-11-01")).toBe("abierto");
    expect(auditLog.events).toHaveLength(0);
  });

  it("S9: si falla la auditoría al reabrir, el mes sigue cerrado y solo queda la entrada del cierre", async () => {
    const { service, repository, auditLog } = montar();
    await service.closeMonth(admin, "2026-11-01");
    auditLog.failWith = new Error("auditoría caída");

    await expect(service.reopenMonth(admin, "2026-11-01")).rejects.toThrow("auditoría caída");

    expect(await repository.getState("2026-11-01")).toBe("cerrado");
    expect(auditLog.events).toHaveLength(1);
  });
});
