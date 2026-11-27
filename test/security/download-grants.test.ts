// Almacén de permisos de descarga: el servidor emite un código opaco de 256 bits, de un solo uso, ligado a
// quien lo pidió, que caduca pronto. Aquí se prueba el formato, el gasto único, la caducidad exacta, el
// límite de entradas y que ni un código raro ni los errores revelan nada.
import { describe, expect, it } from "vitest";
import { createDownloadGrants } from "../../src/security/download-grants.ts";

const FORMATO = /^[A-Za-z0-9_-]{43}$/;
const DUENO = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const CARGA = { fichero: "informe.xlsx" };

// Reloj y generador de bytes controlados: cada llamada al generador da un valor distinto.
function conReloj(opciones: { ttlMs?: number; maxEntries?: number } = {}) {
  let ahora = 1_000_000;
  let contador = 0;
  const almacen = createDownloadGrants<{ fichero: string }>({
    now: () => ahora,
    randomBytes: (n) => {
      contador += 1;
      const bytes = new Uint8Array(n);
      bytes[0] = contador % 256;
      bytes[1] = Math.floor(contador / 256);
      return bytes;
    },
    ...opciones,
  });
  return {
    almacen,
    avanzar: (ms: number) => {
      ahora += ms;
    },
  };
}

describe("almacén de permisos de descarga", () => {
  it("emite códigos de 43 caracteres base64url, distintos entre sí", () => {
    const almacen = createDownloadGrants<{ fichero: string }>();

    const a = almacen.create(DUENO, CARGA);
    const b = almacen.create(DUENO, CARGA);

    expect(a).toMatch(FORMATO);
    expect(b).toMatch(FORMATO);
    expect(a).not.toBe(b);
  });

  it("con bytes inyectados deterministas produce el código esperado", () => {
    const ceros = createDownloadGrants<string>({ randomBytes: (n) => new Uint8Array(n) });
    expect(ceros.create(DUENO, "x")).toBe("A".repeat(43));

    const bytes = Uint8Array.from({ length: 32 }, (_, i) => i);
    const fijos = createDownloadGrants<string>({ randomBytes: () => bytes });
    expect(fijos.create(DUENO, "x")).toBe(Buffer.from(bytes).toString("base64url"));
  });

  it("pide exactamente 32 bytes al generador", () => {
    let pedidos = -1;
    const almacen = createDownloadGrants<string>({
      randomBytes: (n) => {
        pedidos = n;
        return new Uint8Array(n);
      },
    });

    almacen.create(DUENO, "x");

    expect(pedidos).toBe(32);
  });

  it("consume devuelve propietario y carga, y solo sirve una vez", () => {
    const { almacen } = conReloj();
    const codigo = almacen.create(DUENO, CARGA);

    expect(almacen.consume(codigo)).toEqual({ owner: DUENO, payload: CARGA });
    expect(almacen.consume(codigo)).toBeNull();
    expect(almacen.peek(codigo)).toBeNull();
  });

  it("peek no gasta el código", () => {
    const { almacen } = conReloj();
    const codigo = almacen.create(DUENO, CARGA);

    expect(almacen.peek(codigo)).toEqual({ owner: DUENO, payload: CARGA });
    expect(almacen.peek(codigo)).toEqual({ owner: DUENO, payload: CARGA });
    expect(almacen.consume(codigo)).toEqual({ owner: DUENO, payload: CARGA });
  });

  it("caduca exactamente a los ttlMs: justo antes sirve, en el límite ya no", () => {
    const { almacen, avanzar } = conReloj({ ttlMs: 60_000 });
    const codigo = almacen.create(DUENO, CARGA);

    avanzar(59_999);
    expect(almacen.peek(codigo)).not.toBeNull();

    avanzar(1);
    expect(almacen.peek(codigo)).toBeNull();
    expect(almacen.consume(codigo)).toBeNull();
  });

  it("por defecto caduca a los 60 segundos", () => {
    const { almacen, avanzar } = conReloj();
    const codigo = almacen.create(DUENO, CARGA);

    avanzar(59_999);
    expect(almacen.peek(codigo)).not.toBeNull();
    avanzar(1);
    expect(almacen.peek(codigo)).toBeNull();
  });

  it("consume de un código caducado devuelve null y lo borra", () => {
    const { almacen, avanzar } = conReloj({ ttlMs: 1_000 });
    const codigo = almacen.create(DUENO, CARGA);
    avanzar(5_000);

    expect(almacen.consume(codigo)).toBeNull();
    expect(almacen.size()).toBe(0);
  });

  it("peek de un código caducado lo borra", () => {
    const { almacen, avanzar } = conReloj({ ttlMs: 1_000 });
    const codigo = almacen.create(DUENO, CARGA);
    avanzar(1_000);

    expect(almacen.peek(codigo)).toBeNull();
    expect(almacen.size()).toBe(0);
  });

  it("size baja tras consumir y tras caducar", () => {
    const { almacen, avanzar } = conReloj({ ttlMs: 1_000 });
    const a = almacen.create(DUENO, CARGA);
    almacen.create(DUENO, CARGA);
    expect(almacen.size()).toBe(2);

    almacen.consume(a);
    expect(almacen.size()).toBe(1);

    avanzar(1_000);
    expect(almacen.size()).toBe(0);
  });

  it.each([
    ["inventado de otra longitud", "abc"],
    ["vacío", ""],
    ["demasiado largo", "A".repeat(44)],
    ["demasiado corto", "A".repeat(42)],
    ["con caracteres no válidos", "A".repeat(42) + "+"],
    ["con relleno", "A".repeat(42) + "="],
    ["con salto de línea final", "A".repeat(43) + "\n"],
    ["__proto__", "__proto__"],
    ["constructor", "constructor"],
    ["toString", "toString"],
  ])("un código %s no da nada ni lanza", (_nombre, codigo) => {
    const { almacen } = conReloj();
    almacen.create(DUENO, CARGA);

    expect(almacen.peek(codigo)).toBeNull();
    expect(almacen.consume(codigo)).toBeNull();
    expect(almacen.size()).toBe(1);
  });

  it("un código con formato válido pero inventado da null", () => {
    const { almacen } = conReloj();

    expect(almacen.peek("B".repeat(43))).toBeNull();
    expect(almacen.consume("B".repeat(43))).toBeNull();
  });

  it("un valor que no es texto no da nada ni lanza", () => {
    const { almacen } = conReloj();
    const raro = undefined as unknown as string;

    expect(almacen.peek(raro)).toBeNull();
    expect(almacen.consume(raro)).toBeNull();
  });

  it("al llegar al límite purga las caducadas antes de rechazar", () => {
    const { almacen, avanzar } = conReloj({ ttlMs: 1_000, maxEntries: 2 });
    almacen.create(DUENO, CARGA);
    almacen.create(DUENO, CARGA);

    avanzar(1_000);

    expect(() => almacen.create(DUENO, CARGA)).not.toThrow();
    expect(almacen.size()).toBe(1);
  });

  it("con maxEntries vivas rechaza con un mensaje fijo", () => {
    const { almacen } = conReloj({ maxEntries: 2 });
    almacen.create(DUENO, CARGA);
    almacen.create(DUENO, CARGA);

    expect(() => almacen.create(DUENO, CARGA)).toThrow(
      new Error("Demasiadas descargas pendientes."),
    );
    expect(almacen.size()).toBe(2);
  });

  it("tras consumir una entrada vuelve a haber hueco", () => {
    const { almacen } = conReloj({ maxEntries: 1 });
    const codigo = almacen.create(DUENO, CARGA);
    almacen.consume(codigo);

    expect(() => almacen.create(DUENO, CARGA)).not.toThrow();
  });

  it.each([
    ["vacío", ""],
    ["no es texto", 42 as unknown as string],
    ["indefinido", undefined as unknown as string],
  ])("un propietario %s se rechaza con un mensaje fijo", (_nombre, dueno) => {
    const { almacen } = conReloj();

    expect(() => almacen.create(dueno, CARGA)).toThrow(new Error("Propietario no válido."));
    expect(almacen.size()).toBe(0);
  });

  it("los errores no repiten el código ni el propietario", () => {
    const { almacen } = conReloj({ maxEntries: 1 });
    const codigo = almacen.create(DUENO, CARGA);
    let lleno = "";
    try {
      almacen.create("propietario-secreto", CARGA);
    } catch (error) {
      lleno = (error as Error).message;
    }
    let invalido = "";
    try {
      almacen.create(7 as unknown as string, CARGA);
    } catch (error) {
      invalido = (error as Error).message;
    }

    for (const mensaje of [lleno, invalido]) {
      expect(mensaje).not.toContain(codigo);
      expect(mensaje).not.toContain(DUENO);
      expect(mensaje).not.toContain("propietario-secreto");
      expect(mensaje).not.toContain("7");
    }
  });
});
