// Parte 7, C9 (S7): «Una pérdida de permisos se refleja dentro de la ventana de revocación definida y
// comprobada; las escrituras sensibles fallan en ausencia de autorización actual.» La ventana es la vida
// del token de acceso (D-4: 5 minutos): el servidor no guarda sesiones y verifica el token en cada petición.
// Documento: docs/caducidad-y-revocacion.md. Personas y tareas, sintéticas.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TaskServer } from "../../src/mcp/tool-scopes.ts";
import { callModern } from "../characterization/mcp-use/harness.ts";
import { conToken, emisor, entornoOAuthDePrueba } from "./protected-server.ts";

const LUIS = "sintetico-luis";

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

interface Respuesta {
  status: number;
  message: { result?: { structuredContent?: Record<string, unknown> } };
}

const llamar = async (
  servidor: TaskServer,
  name: string,
  args: Record<string, unknown>,
  cabeceras: { authorization: string },
): Promise<Respuesta> =>
  callModern(servidor, "tools/call", { name, arguments: args }, name, cabeceras);

// Luis crea una tarea y pide el permiso de borrado con un token vigente y completo.
async function permisoDeLuis(servidor: TaskServer): Promise<{ id: string; confirmacion: string }> {
  const creada = await llamar(
    servidor,
    "crear_tarea",
    { titulo: "Sintetica", prioridad: "media", fecha_limite: "2030-01-15" },
    conToken(undefined, LUIS),
  );
  const { id } = creada.message.result?.structuredContent?.tarea as { id: string };
  const paso1 = await llamar(servidor, "borrar_tarea", { id }, conToken(undefined, LUIS));
  return { id, confirmacion: paso1.message.result?.structuredContent?.confirmacion as string };
}

async function sigueAhi(servidor: TaskServer, id: string): Promise<boolean> {
  const lista = await llamar(servidor, "listar_tareas", {}, conToken(undefined, LUIS));
  const tareas = lista.message.result?.structuredContent?.tareas as { id: string }[];
  return tareas.some((tarea) => tarea.id === id);
}

describe("C9: caducidad y revocación", () => {
  it("la ventana de revocación definida es de 5 minutos: la vida del token de acceso del realm", () => {
    const realm = JSON.parse(
      readFileSync(
        new URL("../../.devcontainer/keycloak/realm-mcp-app-dev.json", import.meta.url),
        "utf8",
      ),
    ) as { accessTokenLifespan: number };

    expect(realm.accessTokenLifespan).toBe(300);
  });

  it("un borrado confirmado con un token ya caducado falla con 401 y no borra", async () => {
    const servidor = await arrancar();
    const { id, confirmacion } = await permisoDeLuis(servidor);
    const caducado = emisor.firmar(
      emisor.datos({ sub: LUIS, exp: Math.floor(Date.now() / 1000) - 1 }),
    );

    const respuesta = await llamar(
      servidor,
      "borrar_tarea",
      { id, confirmacion },
      {
        authorization: `Bearer ${caducado}`,
      },
    );

    expect(respuesta.status).toBe(401);
    expect(await sigueAhi(servidor, id)).toBe(true);
  });

  it("un permiso de borrado no sustituye al scope: sin tareas:escribir actual, falla con 403 y no borra", async () => {
    const servidor = await arrancar();
    const { id, confirmacion } = await permisoDeLuis(servidor);

    const respuesta = await llamar(
      servidor,
      "borrar_tarea",
      { id, confirmacion },
      conToken("tareas:leer", LUIS),
    );

    expect(respuesta.status).toBe(403);
    expect(await sigueAhi(servidor, id)).toBe(true);
  });

  // Control positivo: con autorización actual, el mismo borrado sí ocurre. Así «sigue ahí» en las pruebas
  // anteriores se debe a la falta de autorización y no a un permiso que nunca funciona.
  it("control positivo: con un token vigente y completo, el mismo borrado sí borra", async () => {
    const servidor = await arrancar();
    const { id, confirmacion } = await permisoDeLuis(servidor);

    const respuesta = await llamar(
      servidor,
      "borrar_tarea",
      { id, confirmacion },
      conToken(undefined, LUIS),
    );

    expect(respuesta.status).toBe(200);
    expect(await sigueAhi(servidor, id)).toBe(false);
  });
});
