// Parte 10, T6 (S4, D2): «Dirección sin motivo recibe resúmenes; con motivo recibe el detalle con alias, y la
// consulta queda auditada con el motivo.» El autorizador real se importa solo desde las pruebas. Datos sintéticos.
import { describe, expect, it } from "vitest";
import type { AuditChangeLog } from "../../src/domain/audit-changes.ts";
import { ROLES, type Role } from "../../src/domain/authorization.ts";
import { createDetailAccess, MAX_REASON_LENGTH } from "../../src/domain/detail-access.ts";
import { DomainError } from "../../src/domain/errors.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { authorize } from "../../src/security/authorization.ts";

const ACTOR_ID = "3c5e7a21-9b4d-4f68-a1c3-0d2e8f6b7a94";
const NOW = new Date("2026-11-26T12:00:00.000Z");

function build(auditLog: AuditChangeLog = new InMemoryAuditChanges()) {
  return {
    auditLog,
    access: createDetailAccess({ authorizer: authorize, auditLog, now: () => NOW }),
  };
}

async function failure(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    return error;
  }
}

describe("detalle de Dirección con motivo", () => {
  it("con motivo, Dirección recibe el detalle y la consulta queda auditada con el motivo", async () => {
    const auditLog = new InMemoryAuditChanges();
    const { access } = build(auditLog);

    const decision = await access.requestDetail(
      { id: ACTOR_ID, role: "direccion" },
      "  Revisión trimestral de carga  ",
    );

    expect(decision).toEqual({ allowed: true, scope: "detalle_con_motivo" });
    expect(auditLog.events()).toEqual([
      {
        occurredAt: NOW,
        actor: ACTOR_ID,
        action: "consultar_detalle",
        resourceType: "consulta",
        resource: null,
        before: null,
        after: null,
        reason: "Revisión trimestral de carga",
        correlation: null,
      },
    ]);
  });

  it("anota la correlación cuando se indica", async () => {
    const auditLog = new InMemoryAuditChanges();
    const { access } = build(auditLog);
    const correlation = "22222222-2222-4222-8222-222222222222";

    await access.requestDetail({ id: ACTOR_ID, role: "direccion" }, "Motivo", { correlation });

    expect(auditLog.events()[0]?.correlation).toBe(correlation);
  });

  it.each([
    ["undefined", undefined],
    ["vacío", ""],
    ["solo espacios", "   \t "],
  ])("sin motivo (%s) lanza no_autorizado y no audita nada", async (_caso, reason) => {
    const auditLog = new InMemoryAuditChanges();
    const { access } = build(auditLog);

    const error = await failure(access.requestDetail({ id: ACTOR_ID, role: "direccion" }, reason));

    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe("no_autorizado");
    expect(auditLog.events()).toEqual([]);
  });

  it.each(ROLES.filter((role): role is Role => role !== "direccion"))(
    "el rol %s no recibe el detalle ni deja un motivo auditado",
    async (role) => {
      const auditLog = new InMemoryAuditChanges();
      const { access } = build(auditLog);

      const error = await failure(access.requestDetail({ id: ACTOR_ID, role }, "Motivo válido"));

      expect((error as DomainError).code).toBe("no_autorizado");
      expect(auditLog.events()).toEqual([]);
    },
  );

  it("si la auditoría falla, la consulta falla y no se sirve el detalle", async () => {
    const failing: AuditChangeLog = { record: () => Promise.reject(new Error("fallo sintético")) };
    const { access } = build(failing);

    const error = await failure(
      access.requestDetail({ id: ACTOR_ID, role: "direccion" }, "Motivo"),
    );

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("fallo sintético");
  });

  it("rechaza un motivo de más de 500 caracteres y no audita", async () => {
    const auditLog = new InMemoryAuditChanges();
    const { access } = build(auditLog);

    const error = await failure(
      access.requestDetail({ id: ACTOR_ID, role: "direccion" }, "x".repeat(MAX_REASON_LENGTH + 1)),
    );

    expect((error as DomainError).code).toBe("entrada_invalida");
    expect(auditLog.events()).toEqual([]);
  });

  it("acepta un motivo de exactamente 500 caracteres", async () => {
    const { access } = build();

    const decision = await access.requestDetail(
      { id: ACTOR_ID, role: "direccion" },
      "x".repeat(MAX_REASON_LENGTH),
    );

    expect(decision.scope).toBe("detalle_con_motivo");
  });

  it("un motivo largo de un rol no autorizado se deniega sin revelar nada del motivo", async () => {
    const { access } = build();

    const error = await failure(
      access.requestDetail({ id: ACTOR_ID, role: "tecnico" }, "x".repeat(MAX_REASON_LENGTH + 1)),
    );

    expect((error as DomainError).code).toBe("no_autorizado");
  });

  it("la entrada auditada no contiene tokens ni subject", async () => {
    const auditLog = new InMemoryAuditChanges();
    const { access } = build(auditLog);

    await access.requestDetail({ id: ACTOR_ID, role: "direccion" }, "Motivo");

    const texto = JSON.stringify(auditLog.events());
    expect(texto).not.toMatch(/token|subject|sub"/i);
  });
});

describe("resúmenes de Dirección", () => {
  it("sin motivo, Dirección recibe resúmenes y no se audita nada", () => {
    const auditLog = new InMemoryAuditChanges();
    const { access } = build(auditLog);

    expect(access.summaryScope({ id: ACTOR_ID, role: "direccion" })).toEqual({
      allowed: true,
      scope: "resumen",
    });
    expect(auditLog.events()).toEqual([]);
  });
});
