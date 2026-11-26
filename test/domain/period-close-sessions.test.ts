// Parte 12, B2 (decisión del responsable): al CERRAR un mes, toda sesión no anulada que EMPEZÓ en ese mes (mes de
// Europe/Madrid) y siga abierta se cierra automáticamente. El fin es el menor de: el instante del cierre y el
// primer instante del mes siguiente en Madrid, para no computar nunca horas fuera del mes cerrado. Reabrir el
// mes NO reabre sesiones. Cada sesión cerrada deja su auditoría. Todo atómico. Se usa la política real
// (`authorize`) y repositorios en memoria. Datos sintéticos.
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { AuditChangeLog, ChangeEvent } from "../../src/domain/audit-changes.ts";
import { createPeriodService } from "../../src/domain/period-service.ts";
import type { WorkSession } from "../../src/domain/sessions/session.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryPeriodRepository } from "../../src/persistence/in-memory-period-repository.ts";
import { InMemorySessionRepository } from "../../src/persistence/in-memory-session-repository.ts";
import { authorize } from "../../src/security/authorization.ts";

const HOUR = 3_600_000;
const admin = { id: randomUUID(), role: "administracion" } as const;
const utc = (y: number, mo: number, d: number, h = 0, mi = 0): Date =>
  new Date(Date.UTC(y, mo - 1, d, h, mi));

// Registro que falla a partir de la entrada número `failAt` (1 = la primera), para probar la atomicidad.
class FlakyAudit implements AuditChangeLog {
  readonly inner = new InMemoryAuditChanges();
  failAt: number | null = null;
  #count = 0;

  async record(event: ChangeEvent): Promise<void> {
    this.#count += 1;
    if (this.failAt !== null && this.#count >= this.failAt) {
      throw new Error("auditoría caída");
    }
    await this.inner.record(event);
  }
}

function mundo(now: Date) {
  const audit = new FlakyAudit();
  const sessions = new InMemorySessionRepository(audit);
  const periods = new InMemoryPeriodRepository(audit, sessions);
  const service = createPeriodService({
    authorizer: authorize,
    repository: periods,
    now: () => now,
  });
  async function abrir(start: Date, ownerId: string = randomUUID(), end: Date | null = null) {
    const session: WorkSession = {
      id: randomUUID(),
      taskId: randomUUID(),
      ownerId,
      startedAt: start,
      endedAt: end,
      createdAt: start,
      updatedAt: start,
      deletedAt: null,
    };
    await sessions.startWithinLimit(session, 10);
    return session;
  }
  const estado = (session: WorkSession): WorkSession | undefined =>
    sessions.snapshot().find((s) => s.id === session.id);
  return { audit, sessions, periods, service, abrir, estado };
}

describe("cerrar un mes cierra las sesiones abiertas que empezaron en él", () => {
  it("una sesión abierta que empezó el 30 a las 17:00 (Madrid) queda cerrada a las 00:00 del día 1 y suma 7 h", async () => {
    const w = mundo(utc(2026, 7, 3, 9));
    const s = await w.abrir(utc(2026, 6, 30, 15)); // 17:00 en Madrid (UTC+2)

    const result = await w.service.closeMonth(admin, "2026-06-01");

    const cerrada = w.estado(s);
    expect(cerrada?.endedAt?.toISOString()).toBe("2026-06-30T22:00:00.000Z");
    expect((cerrada?.endedAt?.getTime() ?? 0) - s.startedAt.getTime()).toBe(7 * HOUR);
    expect(result).toEqual({ closedSessions: 1 });
  });

  it("cierra las sesiones abiertas de técnicos distintos", async () => {
    const w = mundo(utc(2026, 7, 3, 9));
    const a = await w.abrir(utc(2026, 6, 10, 8));
    const b = await w.abrir(utc(2026, 6, 20, 8));

    const result = await w.service.closeMonth(admin, "2026-06-01");

    expect(w.estado(a)?.endedAt).not.toBeNull();
    expect(w.estado(b)?.endedAt).not.toBeNull();
    expect(result.closedSessions).toBe(2);
  });

  it("no toca una sesión abierta que empezó en el mes siguiente", async () => {
    const w = mundo(utc(2026, 7, 3, 9));
    const despues = await w.abrir(utc(2026, 6, 30, 22)); // 00:00 del 1 de julio en Madrid
    const antes = await w.abrir(utc(2026, 6, 30, 21, 59));

    const result = await w.service.closeMonth(admin, "2026-06-01");

    expect(w.estado(despues)?.endedAt).toBeNull();
    expect(w.estado(antes)?.endedAt).not.toBeNull();
    expect(result.closedSessions).toBe(1);
  });

  it("no toca sesiones ya cerradas ni anuladas", async () => {
    const w = mundo(utc(2026, 7, 3, 9));
    const cerrada = await w.abrir(utc(2026, 6, 10, 8), randomUUID(), utc(2026, 6, 10, 9));
    const anulada = await w.abrir(utc(2026, 6, 11, 8));
    await w.sessions.deleteAudited(
      { ...anulada, deletedAt: utc(2026, 6, 11, 9), updatedAt: utc(2026, 6, 11, 9) },
      {
        occurredAt: utc(2026, 6, 11, 9),
        actor: admin.id,
        action: "borrar",
        resourceType: "sesion",
        resource: anulada.id,
        before: null,
        after: null,
        reason: null,
        correlation: null,
      },
    );
    const result = await w.service.closeMonth(admin, "2026-06-01");
    expect(w.estado(cerrada)?.endedAt?.toISOString()).toBe(utc(2026, 6, 10, 9).toISOString());
    expect(w.estado(anulada)?.endedAt).toBeNull();
    expect(result.closedSessions).toBe(0);
  });

  it("un mes sin sesiones abiertas no cambia nada: solo la auditoría del propio cierre", async () => {
    const w = mundo(utc(2026, 7, 3, 9));
    const result = await w.service.closeMonth(admin, "2026-06-01");
    expect(result).toEqual({ closedSessions: 0 });
    expect(w.sessions.snapshot()).toEqual([]);
    expect(w.audit.inner.events().map((e) => e.resourceType)).toEqual(["periodo"]);
  });

  it("si el mes se cierra antes de que acabe, el fin es el instante del cierre", async () => {
    const w = mundo(utc(2026, 6, 15, 12));
    const s = await w.abrir(utc(2026, 6, 15, 8));
    await w.service.closeMonth(admin, "2026-06-01");
    expect(w.estado(s)?.endedAt?.toISOString()).toBe(utc(2026, 6, 15, 12).toISOString());
  });

  it("octubre (cambio de hora a UTC+1): el mes termina a las 23:00 UTC del 31", async () => {
    const w = mundo(utc(2026, 11, 3, 9));
    const s = await w.abrir(utc(2026, 10, 25, 0, 30)); // cruza el cambio de hora del 25
    await w.service.closeMonth(admin, "2026-10-01");
    expect(w.estado(s)?.endedAt?.toISOString()).toBe("2026-10-31T23:00:00.000Z");
  });

  it("marzo (cambio de hora a UTC+2): el mes empieza a las 23:00 UTC del 28 de febrero y termina a las 22:00 UTC del 31", async () => {
    const w = mundo(utc(2026, 4, 3, 9));
    const dentro = await w.abrir(utc(2026, 2, 28, 23, 30)); // 00:30 del 1 de marzo en Madrid
    const fuera = await w.abrir(utc(2026, 2, 28, 22, 59)); // 23:59 del 28 de febrero en Madrid
    const final = await w.abrir(utc(2026, 3, 29, 0, 30)); // cruza el cambio de hora del 29 de marzo
    await w.service.closeMonth(admin, "2026-03-01");
    expect(w.estado(dentro)?.endedAt?.toISOString()).toBe("2026-03-31T22:00:00.000Z");
    expect(w.estado(final)?.endedAt?.toISOString()).toBe("2026-03-31T22:00:00.000Z");
    expect(w.estado(fuera)?.endedAt).toBeNull();
  });

  it("cada sesión cerrada deja su auditoría: corregir, sesión, fin null -> instante, ejecutor y marca de cierre de mes", async () => {
    const w = mundo(utc(2026, 7, 3, 9));
    const s = await w.abrir(utc(2026, 6, 30, 15));
    await w.service.closeMonth(admin, "2026-06-01");
    const eventos = w.audit.inner.events().filter((e) => e.resourceType === "sesion");
    expect(eventos).toEqual([
      {
        occurredAt: utc(2026, 7, 3, 9),
        actor: admin.id,
        action: "corregir",
        resourceType: "sesion",
        resource: s.id,
        before: { endedAt: null },
        after: { endedAt: "2026-06-30T22:00:00.000Z", cierreDeMes: "2026-06-01" },
        reason: null,
        correlation: null,
      },
    ]);
    expect(JSON.stringify(eventos)).not.toContain(s.ownerId);
  });

  it("una sesión cerrada por el cierre ya no ocupa hueco de las dos abiertas", async () => {
    const w = mundo(utc(2026, 7, 3, 9));
    const dueño = randomUUID();
    await w.abrir(utc(2026, 6, 29, 8), dueño);
    await w.abrir(utc(2026, 6, 30, 8), dueño);
    expect((await w.sessions.findOpenByOwner(dueño)).length).toBe(2);
    await w.service.closeMonth(admin, "2026-06-01");
    expect(await w.sessions.findOpenByOwner(dueño)).toEqual([]);
    const nueva: WorkSession = {
      id: randomUUID(),
      taskId: randomUUID(),
      ownerId: dueño,
      startedAt: utc(2026, 7, 3, 9),
      endedAt: null,
      createdAt: utc(2026, 7, 3, 9),
      updatedAt: utc(2026, 7, 3, 9),
      deletedAt: null,
    };
    expect((await w.sessions.startWithinLimit(nueva, 2)).kind).toBe("started");
  });

  it("reabrir el mes no reabre las sesiones cerradas", async () => {
    const w = mundo(utc(2026, 7, 3, 9));
    const s = await w.abrir(utc(2026, 6, 30, 15));
    await w.service.closeMonth(admin, "2026-06-01");
    await w.service.reopenMonth(admin, "2026-06-01");
    expect(w.estado(s)?.endedAt?.toISOString()).toBe("2026-06-30T22:00:00.000Z");
  });

  it("un mes ya cerrado rechaza el cierre y no vuelve a tocar nada", async () => {
    const w = mundo(utc(2026, 7, 3, 9));
    await w.service.closeMonth(admin, "2026-06-01");
    await expect(w.service.closeMonth(admin, "2026-06-01")).rejects.toMatchObject({
      code: "estado_sin_cambio",
    });
  });

  it("quien no puede cerrar el mes (lo decide authorize) no cierra sesiones", async () => {
    const w = mundo(utc(2026, 7, 3, 9));
    const s = await w.abrir(utc(2026, 6, 30, 15));
    await expect(
      w.service.closeMonth({ id: randomUUID(), role: "tecnico" }, "2026-06-01"),
    ).rejects.toMatchObject({ code: "no_autorizado" });
    expect(w.estado(s)?.endedAt).toBeNull();
  });
});

describe("atomicidad: el cierre del mes, el de las sesiones y su auditoría son una sola operación", () => {
  it.each([1, 2, 3])(
    "si falla la auditoría en la entrada %s, ni el mes queda cerrado ni las sesiones",
    async (failAt) => {
      const w = mundo(utc(2026, 7, 3, 9));
      const a = await w.abrir(utc(2026, 6, 10, 8));
      const b = await w.abrir(utc(2026, 6, 20, 8));
      w.audit.failAt = failAt;
      await expect(w.service.closeMonth(admin, "2026-06-01")).rejects.toThrow("auditoría caída");
      expect(await w.periods.getState("2026-06-01")).toBe("abierto");
      expect(w.estado(a)?.endedAt).toBeNull();
      expect(w.estado(b)?.endedAt).toBeNull();
      // En memoria el registro de auditoría solo se puede añadir: lo atómico es el ESTADO (mes y sesiones). En
      // PostgreSQL la auditoría va en la misma transacción (prueba de integración).
    },
  );
});
