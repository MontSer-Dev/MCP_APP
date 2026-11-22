// Parte 4, S3: «La identidad del usuario sale del contexto del servidor (en local, un valor fijo de
// configuración), nunca de los argumentos». Decisión D-3: variable de entorno validada con Zod. Si falta
// o no es válida, se deniega con un error genérico (sin identidad por defecto ni detalle hacia fuera).
import { describe, expect, it } from "vitest";
import { localSubject } from "../../src/config/local-subject.ts";

const VALIDO = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

describe("identidad local del servidor", () => {
  it("devuelve el identificador de LOCAL_OWNER_ID cuando es un UUID", () => {
    expect(localSubject({ LOCAL_OWNER_ID: VALIDO })).toBe(VALIDO);
  });

  it.each([
    ["sin la variable", {}],
    ["vacía", { LOCAL_OWNER_ID: "" }],
    ["que no es un UUID", { LOCAL_OWNER_ID: "ana" }],
    ["con espacios alrededor", { LOCAL_OWNER_ID: ` ${VALIDO} ` }],
  ])("falla %s, con un mensaje genérico que no repite el valor", (_caso, env) => {
    expect(() => localSubject(env)).toThrow(/^El servidor no está configurado\.$/);
  });
});
