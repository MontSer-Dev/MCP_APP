// Pruebas de la política de autorización de las Etapas 1 a 3 (Parte 3, POL-001): «solo el propietario»
// y denegar por defecto. La función es la única que decide (CLAUDE.md).
import { describe, expect, it } from "vitest";
import { type TaskAction } from "../../src/domain/authorization.ts";
import { ownerOnlyPolicy } from "../../src/security/authorization.ts";

const PEPE = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

describe("política «solo el propietario»", () => {
  it.each(["listar", "leer", "crear", "editar", "completar", "borrar"] as const)(
    "permite %s y limita el ámbito al propio sujeto",
    (action) => {
      expect(ownerOnlyPolicy.authorize(PEPE, action)).toEqual({ allowed: true, ownerId: PEPE });
    },
  );

  it("deniega por defecto una acción que no conoce", () => {
    const desconocida = "exportar_todo" as unknown as TaskAction;

    expect(ownerOnlyPolicy.authorize(PEPE, desconocida)).toEqual({ allowed: false });
  });

  it("deniega un sujeto vacío", () => {
    expect(ownerOnlyPolicy.authorize("", "leer")).toEqual({ allowed: false });
  });
});
