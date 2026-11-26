// Contrato común del repositorio de periodos de mes (Parte 10, T5; D11): estado `abierto`/`cerrado` por mes.
// Lo cumplen la versión en memoria y la de PostgreSQL. Datos sintéticos. Cada prueba usa un mes propio
// (año aleatorio lejano) porque en PostgreSQL las filas no se limpian entre pruebas.
import { randomInt } from "node:crypto";
import { describe, expect, it } from "vitest";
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
