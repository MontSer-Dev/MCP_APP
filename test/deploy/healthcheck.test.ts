// Parte 8, B1: el healthcheck de la imagen. Sin shell en distroless, es un script de Node: el servidor está
// vivo si contesta por HTTP con un estado menor que 500 (un 401 sin token o un 403 por la cabecera Host
// también cuentan). Se ejecuta como proceso, igual que dentro del contenedor.
import { execFile } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";

let servidor: Server | undefined;

const cerrar = async (): Promise<void> => {
  const actual = servidor;
  servidor = undefined;
  if (actual === undefined) return;
  await new Promise<void>((listo) => {
    actual.close(() => {
      listo();
    });
  });
};

afterEach(cerrar);

async function servidorQueResponde(estado: number): Promise<number> {
  const nuevo = createServer((_peticion, respuesta) => {
    respuesta.statusCode = estado;
    respuesta.end();
  });
  servidor = nuevo;
  await new Promise<void>((listo) => nuevo.listen(0, "127.0.0.1", listo));
  return (nuevo.address() as AddressInfo).port;
}

// Asíncrono: el servidor de prueba vive en este mismo proceso y tiene que poder contestar mientras tanto.
async function comprobar(puerto: number): Promise<number> {
  try {
    await promisify(execFile)(process.execPath, ["src/healthcheck.ts"], {
      env: { PATH: process.env.PATH, PORT: String(puerto) },
      timeout: 15_000,
    });
    return 0;
  } catch (error) {
    return (error as { code?: number }).code ?? -1;
  }
}

describe("B1: healthcheck", () => {
  it.each([200, 401, 403])("con un %i el servidor está vivo", async (estado) => {
    expect(await comprobar(await servidorQueResponde(estado))).toBe(0);
  });

  it("con un 500 no está sano", async () => {
    expect(await comprobar(await servidorQueResponde(500))).toBe(1);
  });

  it("si nadie escucha, no está sano", async () => {
    const puerto = await servidorQueResponde(200);
    await cerrar();

    expect(await comprobar(puerto)).toBe(1);
  });

  // Aviso del verificador de la PR B: un servidor que acepta la conexión pero nunca contesta no está sano,
  // y el script se rinde a los 3 segundos, antes del límite de 5 del HEALTHCHECK.
  it("si el servidor nunca contesta, no está sano y se rinde antes de 5 segundos", async () => {
    const mudo = createServer(() => {
      // No contesta nunca.
    });
    servidor = mudo;
    await new Promise<void>((listo) => mudo.listen(0, "127.0.0.1", listo));
    const inicio = Date.now();
    try {
      expect(await comprobar((mudo.address() as AddressInfo).port)).toBe(1);
      expect(Date.now() - inicio).toBeLessThan(5000);
    } finally {
      mudo.closeAllConnections();
    }
  });
});
