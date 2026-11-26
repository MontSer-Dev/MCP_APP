// @vitest-environment jsdom
// Adaptador de la descarga al host (H8, opción A): envía «ui/download-file» al host por postMessage y espera su
// respuesta con el mismo contrato que App.downloadFile de ext-apps 2.0.3 (devuelve { isError? }, lanza si
// caduca o el host rechaza). La prueba hace de host: jsdom no tiene un padre distinto, así que se espía
// window.parent.postMessage y se entregan las respuestas como eventos «message» con source window.parent.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { XLSX_MIME } from "../../../src/mcp/report-contracts.ts";
import {
  ESPERA_MAXIMA_MS,
  descargarArchivo,
  type PeticionDeDescarga,
} from "../../../views/informe-mensual/download-file.ts";

const PETICION: PeticionDeDescarga = {
  contents: [
    {
      type: "resource",
      resource: { uri: "file:///informe-2026-10.xlsx", mimeType: XLSX_MIME, blob: "UEsDBA==" },
    },
  ],
};

let enviados: { message: unknown; targetOrigin: unknown }[];

function responder(datos: unknown, origen: Window | null = window.parent) {
  window.dispatchEvent(new MessageEvent("message", { data: datos, source: origen }));
}

function idEnviado(): string {
  return (enviados[0]?.message as { id: string }).id;
}

beforeEach(() => {
  vi.useFakeTimers();
  enviados = [];
  vi.spyOn(window.parent, "postMessage").mockImplementation(((
    message: unknown,
    targetOrigin: unknown,
  ) => {
    enviados.push({ message, targetOrigin });
  }) as typeof window.postMessage);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("descargarArchivo", () => {
  it("envía ui/download-file al host en JSON-RPC con el archivo tal cual", () => {
    void descargarArchivo(PETICION);

    expect(enviados).toHaveLength(1);
    expect(enviados[0]?.message).toEqual({
      jsonrpc: "2.0",
      id: idEnviado(),
      method: "ui/download-file",
      params: PETICION,
    });
  });

  it("devuelve el resultado del host cuando contesta con su id", async () => {
    const promesa = descargarArchivo(PETICION);

    responder({ jsonrpc: "2.0", id: idEnviado(), result: {} });

    await expect(promesa).resolves.toEqual({});
  });

  it("devuelve isError true cuando el host deniega la descarga", async () => {
    const promesa = descargarArchivo(PETICION);

    responder({ jsonrpc: "2.0", id: idEnviado(), result: { isError: true } });

    await expect(promesa).resolves.toEqual({ isError: true });
  });

  it("ignora los mensajes de otro origen y los de otra petición", async () => {
    const promesa = descargarArchivo(PETICION);
    let resuelta = false;
    void promesa.then(() => {
      resuelta = true;
    });

    responder({ jsonrpc: "2.0", id: idEnviado(), result: {} }, null);
    responder({ jsonrpc: "2.0", id: "otra", result: {} });
    await Promise.resolve();
    expect(resuelta).toBe(false);

    responder({ jsonrpc: "2.0", id: idEnviado(), result: {} });
    await expect(promesa).resolves.toEqual({});
  });

  it("lanza si el host contesta con un error de protocolo, sin su detalle", async () => {
    const promesa = descargarArchivo(PETICION);

    responder({ jsonrpc: "2.0", id: idEnviado(), error: { code: -32601, message: "secreto" } });

    await expect(promesa).rejects.toThrow("El host rechazó la petición de descarga.");
  });

  it("lanza si el host no contesta a tiempo", async () => {
    const promesa = descargarArchivo(PETICION);
    const rechazada = expect(promesa).rejects.toThrow("El host no respondió");

    await vi.advanceTimersByTimeAsync(ESPERA_MAXIMA_MS);

    await rechazada;
  });

  it("deja de escuchar al terminar: una respuesta repetida no hace nada", async () => {
    const promesa = descargarArchivo(PETICION);
    const quitar = vi.spyOn(window, "removeEventListener");

    responder({ jsonrpc: "2.0", id: idEnviado(), result: {} });
    await promesa;

    expect(quitar).toHaveBeenCalledWith("message", expect.any(Function));
  });
});
