// Parte 13 (D3): contrato común del directorio de nombres visibles. Lo cumplen la versión en memoria y la de
// PostgreSQL (app.users.nombre_visible). Datos sintéticos con identificadores y nombres aleatorios (la base de
// pruebas se comparte y `nombre_visible` es único).
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { DisplayNameDirectory } from "../../src/domain/monthly-report/report-ports.ts";

export interface DisplayNamesFixture {
  readonly directory: DisplayNameDirectory;
  // Da de alta a un técnico con ese nombre visible (null: sin nombre visible).
  readonly addUser: (id: string, displayName: string | null) => Promise<void>;
}

export function displayNamesContract(name: string, create: () => Promise<DisplayNamesFixture>) {
  describe(`contrato de DisplayNameDirectory: ${name}`, () => {
    it("devuelve el nombre visible de cada técnico que lo tiene", async () => {
      const f = await create();
      const a = randomUUID();
      const b = randomUUID();
      await f.addUser(a, `Persona ${a.slice(0, 8)}`);
      await f.addUser(b, `Persona ${b.slice(0, 8)}`);

      const names = await f.directory.displayNamesFor([a, b]);

      expect(names.get(a)).toBe(`Persona ${a.slice(0, 8)}`);
      expect(names.get(b)).toBe(`Persona ${b.slice(0, 8)}`);
    });

    it("omite a quien no tiene nombre visible o no existe", async () => {
      const f = await create();
      const sin = randomUUID();
      await f.addUser(sin, null);
      const names = await f.directory.displayNamesFor([sin, randomUUID()]);
      expect(names.size).toBe(0);
    });

    it("sin ids devuelve un mapa vacío y solo responde por los ids pedidos", async () => {
      const f = await create();
      const pedido = randomUUID();
      const otro = randomUUID();
      await f.addUser(pedido, `Persona ${pedido.slice(0, 8)}`);
      await f.addUser(otro, `Persona ${otro.slice(0, 8)}`);
      expect((await f.directory.displayNamesFor([])).size).toBe(0);
      expect([...(await f.directory.displayNamesFor([pedido])).keys()]).toEqual([pedido]);
    });
  });
}
