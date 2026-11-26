// Reglas de las asociaciones técnico -> responsable en memoria: las mismas que impone la migración 006
// (trigger y CHECK). Datos sintéticos.
import { beforeEach, describe, expect, it } from "vitest";
import { TeamRuleError, type TeamRepository } from "../../src/domain/team.ts";
import { InMemoryTeamRepository } from "../../src/persistence/in-memory-team-repository.ts";

const RESP_1 = "aaaa0000-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const RESP_2 = "aaaa0001-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const TEC_1 = "aaaa1111-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const TEC_2 = "aaaa2222-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const ADMIN = "aaaa3333-bbbb-4ccc-8ddd-eeeeeeeeeeee";

let seq = 0;
const id = (): string => `cccc0000-bbbb-4ccc-8ddd-${(++seq).toString(16).padStart(12, "0")}`;

describe("repositorio de asociaciones en memoria", () => {
  let repo: TeamRepository;

  const alta = (technicianId: string, managerId: string, validFrom: string) =>
    repo.assign({ id: id(), technicianId, managerId, validFrom, createdBy: ADMIN });

  beforeEach(() => {
    repo = new InMemoryTeamRepository();
  });

  it("da de alta una asociación vigente y la lista por responsable", async () => {
    const a = await alta(TEC_1, RESP_1, "2026-01-01");
    await alta(TEC_2, RESP_2, "2026-01-01");

    expect(a.validTo).toBeNull();
    expect(await repo.listByManager(RESP_1)).toEqual([a]);
    expect(await repo.listByManager(TEC_1)).toEqual([]);
  });

  it("nadie se asocia consigo mismo", async () => {
    await expect(alta(TEC_1, TEC_1, "2026-01-01")).rejects.toBeInstanceOf(TeamRuleError);
  });

  it("un técnico tiene como mucho un responsable por fecha", async () => {
    await alta(TEC_1, RESP_1, "2026-01-01");

    await expect(alta(TEC_1, RESP_2, "2026-06-01")).rejects.toMatchObject({
      code: "technician-has-manager",
    });
  });

  it("tras cerrar la asociación, el técnico puede pasar a otro responsable sin solape", async () => {
    const a = await alta(TEC_1, RESP_1, "2026-01-01");
    await repo.close(a.id, "2026-06-01");

    await expect(alta(TEC_1, RESP_2, "2026-05-31")).rejects.toMatchObject({
      code: "technician-has-manager",
    });
    const b = await alta(TEC_1, RESP_2, "2026-06-01");
    expect(b.managerId).toBe(RESP_2);
  });

  it("un responsable no puede estar a cargo de otro responsable en fechas solapadas", async () => {
    await alta(TEC_1, RESP_1, "2026-01-01");

    // RESP_1 ya es responsable: no puede ser técnico de otro.
    await expect(alta(RESP_1, RESP_2, "2026-03-01")).rejects.toMatchObject({
      code: "manager-is-technician",
    });
    // TEC_1 ya es técnico: no puede ser responsable de otro.
    await expect(alta(TEC_2, TEC_1, "2026-03-01")).rejects.toMatchObject({
      code: "manager-is-technician",
    });
  });

  it("sin solape de fechas, una persona puede cambiar de papel", async () => {
    const a = await alta(TEC_1, RESP_1, "2026-01-01");
    await repo.close(a.id, "2026-03-01");

    const b = await alta(TEC_2, TEC_1, "2026-03-01");
    expect(b.managerId).toBe(TEC_1);
  });

  it("cerrar exige validTo posterior a validFrom", async () => {
    const a = await alta(TEC_1, RESP_1, "2026-01-01");

    await expect(repo.close(a.id, "2026-01-01")).rejects.toMatchObject({ code: "invalid-period" });
    await expect(repo.close(a.id, "2025-12-31")).rejects.toMatchObject({ code: "invalid-period" });
  });

  it("una asociación solo puede cerrarse una vez", async () => {
    const a = await alta(TEC_1, RESP_1, "2026-01-01");
    await repo.close(a.id, "2026-06-01");

    await expect(repo.close(a.id, "2026-07-01")).rejects.toMatchObject({ code: "already-closed" });
    expect((await repo.listByManager(RESP_1))[0]?.validTo).toBe("2026-06-01");
  });

  it("cerrar una asociación inexistente falla", async () => {
    await expect(repo.close(id(), "2026-06-01")).rejects.toMatchObject({ code: "not-found" });
  });

  it("no ofrece ninguna forma de borrar el historial", () => {
    expect("delete" in repo).toBe(false);
    expect("remove" in repo).toBe(false);
  });
});
