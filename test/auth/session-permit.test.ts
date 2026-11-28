// Parte 7, C9 (D-5): el permiso de borrado queda ligado a la sesión de Keycloak (`sid`) que lo pidió. El
// token real de Keycloak trae `sid` (prueba manual, L22). Un permiso pedido en una sesión no sirve desde
// otra sesión de la misma persona, por ejemplo si se robó y se reenvía con otro token. Personas, sesiones y
// tareas, sintéticas.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TaskServer } from "../../src/mcp/tool-scopes.ts";
import { callModern } from "../characterization/mcp-use/harness.ts";
import { emisor, entornoOAuthDePrueba, LEER_Y_ESCRIBIR } from "./protected-server.ts";

const LUIS = "sintetico-luis";
const SESION = "sesion-sintetica-1";
const OTRA_SESION = "sesion-sintetica-2";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function arrancar(): Promise<TaskServer> {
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
  return modulo.default;
}

const enSesion = (sid: string): { authorization: string } => ({
  authorization: `Bearer ${emisor.firmar(emisor.datos({ scope: LEER_Y_ESCRIBIR, sub: LUIS, sid, realm_access: { roles: ["tecnico"] } }))}`,
});

interface Respuesta {
  status: number;
  message: { result?: { isError?: boolean; structuredContent?: Record<string, unknown> } };
}

const llamar = async (
  servidor: TaskServer,
  name: string,
  args: Record<string, unknown>,
  cabeceras: { authorization: string },
): Promise<Respuesta> =>
  callModern(servidor, "tools/call", { name, arguments: args }, name, cabeceras);

async function tareaConPermiso(
  servidor: TaskServer,
): Promise<{ id: string; confirmacion: string }> {
  const creada = await llamar(
    servidor,
    "crear_tarea",
    { titulo: "Sintetica", prioridad: "media", fecha_limite: "2030-01-15" },
    enSesion(SESION),
  );
  const { id } = creada.message.result?.structuredContent?.tarea as { id: string };
  const paso1 = await llamar(servidor, "borrar_tarea", { id }, enSesion(SESION));
  return { id, confirmacion: paso1.message.result?.structuredContent?.confirmacion as string };
}

async function sigueAhi(servidor: TaskServer, id: string): Promise<boolean> {
  const lista = await llamar(servidor, "listar_tareas", {}, enSesion(SESION));
  const tareas = lista.message.result?.structuredContent?.tareas as { id: string }[];
  return tareas.some((tarea) => tarea.id === id);
}

describe("C9: permiso de borrado ligado a la sesión (sid)", () => {
  it("desde otra sesión de la misma persona, el permiso responde igual que uno inventado y no borra", async () => {
    const servidor = await arrancar();
    const { id, confirmacion } = await tareaConPermiso(servidor);
    const inventado = await llamar(
      servidor,
      "borrar_tarea",
      { id, confirmacion: "A".repeat(43) },
      enSesion(OTRA_SESION),
    );

    const desdeOtraSesion = await llamar(
      servidor,
      "borrar_tarea",
      { id, confirmacion },
      enSesion(OTRA_SESION),
    );

    expect(desdeOtraSesion.message.result?.isError).toBe(true);
    expect(desdeOtraSesion.message.result).toEqual(inventado.message.result);
    expect(await sigueAhi(servidor, id)).toBe(true);
  });

  it("control positivo: en la misma sesión, el permiso borra la tarea", async () => {
    const servidor = await arrancar();
    const { id, confirmacion } = await tareaConPermiso(servidor);

    const respuesta = await llamar(
      servidor,
      "borrar_tarea",
      { id, confirmacion },
      enSesion(SESION),
    );

    expect(respuesta.message.result?.isError).toBeUndefined();
    expect(await sigueAhi(servidor, id)).toBe(false);
  });
});
