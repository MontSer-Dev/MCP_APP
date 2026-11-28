// Parte 7, C7 (S3.7, S6): «Los tokens no aparecen en registros y nunca se reenvían a otros servicios.»
// Se arranca el servidor real de index.ts y se hacen llamadas válidas, con error de herramienta, sin el scope
// necesario y con un token falso. Durante todas ellas se captura lo que sale del proceso: consola, auditoría,
// respuestas y peticiones de salida (la única es la descarga de las claves públicas del emisor). Ningún
// token puede aparecer en nada de eso. Tokens y personas, sintéticos.
import { randomUUID } from "node:crypto";
import { inspect } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TaskServer } from "../../src/mcp/tool-scopes.ts";
import { callModern } from "../characterization/mcp-use/harness.ts";
import { conToken, emisor, entornoOAuthDePrueba } from "./protected-server.ts";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

const CONSOLA = ["log", "info", "warn", "error", "debug", "trace"] as const;

interface Capturas {
  readonly consola: string[];
  readonly auditoria: unknown[];
  readonly salidas: { url: string; cabeceras: [string, string][]; cuerpo: unknown }[];
  readonly respuestas: unknown[];
}

// Arranca index.ts con todos los canales espiados. La auditoría se espía en la misma copia del módulo que
// usa index.ts (vi.resetModules carga una nueva en cada prueba).
async function arrancarEspiado(): Promise<{
  servidor: TaskServer;
  capturas: Capturas;
  recogerAuditoria: () => void;
}> {
  const capturas: Capturas = { consola: [], auditoria: [], salidas: [], respuestas: [] };
  for (const metodo of CONSOLA) {
    vi.spyOn(console, metodo).mockImplementation((...args: unknown[]) => {
      capturas.consola.push(args.map((arg) => inspect(arg, { depth: 10 })).join(" "));
    });
  }
  for (const flujo of [process.stdout, process.stderr]) {
    vi.spyOn(flujo, "write").mockImplementation((trozo: string | Uint8Array) => {
      capturas.consola.push(String(trozo));
      return true;
    });
  }
  const fetchOriginal = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation((entrada, init) => {
    const peticion = new Request(entrada, init);
    capturas.salidas.push({
      url: peticion.url,
      cabeceras: [...peticion.headers.entries()],
      cuerpo: init?.body ?? null,
    });
    return fetchOriginal(entrada, init);
  });

  entornoOAuthDePrueba();
  vi.resetModules();
  const modulo = await import("../../index.ts");
  modulo.default.__primeViews({
    "lista-tareas": { kind: "inline", js: "", css: "" },
    "mi-trabajo": { kind: "inline", js: "", css: "" },
    "mi-equipo": { kind: "inline", js: "", css: "" },
    "informe-mensual": { kind: "inline", js: "", css: "" },
    "resumen-tareas": { kind: "inline", js: "", css: "" },
  });
  const { InMemoryAuditLog } = await import("../../src/persistence/in-memory-audit-log.ts");
  // Sin mockImplementation, el espía deja pasar la llamada y guarda los eventos recibidos.
  const auditoria = vi.spyOn(InMemoryAuditLog.prototype, "record");
  const recogerAuditoria = () => capturas.auditoria.push(...auditoria.mock.calls.map(([e]) => e));
  return { servidor: modulo.default, capturas, recogerAuditoria };
}

const bearer = (cabecera: { authorization: string }) =>
  cabecera.authorization.slice("Bearer ".length);

describe("C7: los tokens no salen del servidor", () => {
  it("no aparecen en la consola, la auditoría, las respuestas ni las peticiones de salida", async () => {
    const { servidor, capturas, recogerAuditoria } = await arrancarEspiado();
    const completo = bearer(conToken(undefined, "sintetico-pepe"));
    const soloLectura = bearer(conToken("tareas:leer", "sintetico-pepe"));
    const falso = emisor.firmar(emisor.datos({ sub: "sintetico-pepe" }), "otra-clave");

    const llamadas: [string, Record<string, unknown>, string][] = [
      ["listar_tareas", {}, completo],
      [
        "crear_tarea",
        { titulo: "Tarea sintetica", prioridad: "media", fecha_limite: "2030-01-15" },
        completo,
      ],
      ["completar_tarea", { id: randomUUID(), estado: "completada" }, completo],
      [
        "crear_tarea",
        { titulo: "Sin permiso", prioridad: "media", fecha_limite: "2030-01-15" },
        soloLectura,
      ],
      ["listar_tareas", {}, falso],
    ];
    for (const [nombre, args, token] of llamadas) {
      const { status, headers, message } = await callModern(
        servidor,
        "tools/call",
        { name: nombre, arguments: args },
        nombre,
        { authorization: `Bearer ${token}` },
      );
      capturas.respuestas.push({ status, cabeceras: [...headers.entries()], message });
    }

    recogerAuditoria();
    // Los canales capturaron de verdad: hubo escrituras auditadas, respuestas de cada tipo y la descarga
    // de claves públicas. Sin esto, «no aparece» podría ser cierto solo porque no se capturó nada.
    expect(capturas.auditoria.length).toBeGreaterThanOrEqual(2);
    expect(capturas.respuestas.map((r) => (r as { status: number }).status)).toEqual([
      200, 200, 200, 403, 401,
    ]);
    expect(capturas.salidas.map((s) => s.url)).toContain(emisor.jwksUrl.href);

    // Ninguna petición de salida lleva credenciales.
    for (const salida of capturas.salidas) {
      expect(salida.cabeceras.map(([nombre]) => nombre)).not.toContain("authorization");
    }

    // Ni el token, ni sus partes (contenido y firma), ni el sub que lleva dentro: la depuración de mcp-use,
    // por ejemplo, no escribe el token entero sino su contenido decodificado.
    const todo = JSON.stringify(capturas);
    for (const token of [completo, soloLectura, falso]) {
      const [, contenido = token, firma = token] = token.split(".");
      expect(todo).not.toContain(token);
      expect(todo).not.toContain(contenido);
      expect(todo).not.toContain(firma);
    }
    expect(todo).not.toContain("sintetico-pepe");
  });
});
