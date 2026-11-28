// Contrato común del registro de usuarios (cierre de la Parte 13): lo cumplen la versión en memoria y la de
// PostgreSQL. Un técnico recibe un alias fijo e irrepetible (D5: TEC-0001, TEC-0002…) la primera vez que se
// registra; un responsable o el usuario de sistema no llevan alias. Registrar dos veces no cambia nada. En
// PostgreSQL la base se comparte entre ficheros: nunca se supone un número de alias concreto.
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { UserRegistry } from "../../src/domain/user-registry.ts";

const ALIAS = /^TEC-\d{4,}$/;
const numero = (alias: string | null): number => Number((alias ?? "").slice(4));

export function userRegistryContract(nuevo: () => Promise<UserRegistry>) {
  describe("contrato del registro de usuarios", () => {
    it("un técnico recibe un alias con el formato TEC-0000 y lo conserva al registrarlo otra vez", async () => {
      const registro = await nuevo();
      const id = randomUUID();

      const primero = await registro.ensure(id, "tecnico");
      const segundo = await registro.ensure(id, "tecnico");

      expect(primero.alias).toMatch(ALIAS);
      expect(segundo).toEqual(primero);
    });

    it("dos técnicos distintos reciben alias distintos y crecientes", async () => {
      const registro = await nuevo();

      const a = await registro.ensure(randomUUID(), "tecnico");
      const b = await registro.ensure(randomUUID(), "tecnico");

      expect(a.alias).not.toBe(b.alias);
      expect(numero(b.alias)).toBeGreaterThan(numero(a.alias));
    });

    it("un responsable y el usuario de sistema se registran sin alias", async () => {
      const registro = await nuevo();

      expect(await registro.ensure(randomUUID(), "responsable")).toEqual({ alias: null });
      expect(await registro.ensure(randomUUID(), "sistema")).toEqual({ alias: null });
    });

    it("quien ya está registrado sin alias (responsable) y pasa a técnico recibe su alias una sola vez", async () => {
      const registro = await nuevo();
      const id = randomUUID();
      await registro.ensure(id, "responsable");

      const comoTecnico = await registro.ensure(id, "tecnico");

      expect(comoTecnico.alias).toMatch(ALIAS);
      expect(await registro.ensure(id, "tecnico")).toEqual(comoTecnico);
    });
  });
}
