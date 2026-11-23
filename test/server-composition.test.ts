// Parte 4 (C6): montaje del servidor real en index.ts. La identidad sale de LOCAL_OWNER_ID (D-3), nunca de
// los argumentos; sin ella, listar_tareas se deniega con un mensaje genérico. Parte 7 (C4): el servidor
// exige un token del emisor configurado (aquí, el de prueba) y cada llamada lo lleva.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TaskServer } from "../src/mcp/tool-scopes.ts";
import { conToken, entornoOAuthDePrueba } from "./auth/protected-server.ts";
import { callModern } from "./characterization/mcp-use/harness.ts";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function arrancar(env: Record<string, string | undefined>): Promise<TaskServer> {
  entornoOAuthDePrueba();
  for (const [clave, valor] of Object.entries(env)) vi.stubEnv(clave, valor);
  vi.resetModules();
  const modulo = await import("../index.ts");
  modulo.default.__primeViews({ "lista-tareas": { kind: "inline", js: "", css: "" } });
  return modulo.default;
}

async function listar(servidor: TaskServer) {
  const { message } = await callModern(
    servidor,
    "tools/call",
    { name: "listar_tareas", arguments: {} },
    "listar_tareas",
    conToken(),
  );
  return message as { result?: { content: { text: string }[]; isError?: boolean } };
}

const LOCAL = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

describe("servidor de index.ts", () => {
  // Parte 6, C8 (S2.7; aviso A2 del verificador de la PR B): como las herramientas de escritura, el error
  // interno de listar_tareas lleva el mensaje genérico con su referencia, en lugar del mensaje original.
  it("sin LOCAL_OWNER_ID deniega listar_tareas con un mensaje genérico y su referencia", async () => {
    const message = await listar(await arrancar({ LOCAL_OWNER_ID: undefined }));

    expect(message.result?.isError).toBe(true);
    expect(message.result?.content[0]?.text).toMatch(
      /^Ha ocurrido un error\. Inténtalo de nuevo más tarde\. Referencia: [0-9a-f-]{36}\.$/,
    );
  });

  it("con LOCAL_OWNER_ID válido lista las tareas de ese usuario", async () => {
    const message = await listar(await arrancar({ LOCAL_OWNER_ID: LOCAL }));

    expect(message.result?.isError).toBeUndefined();
    expect(message.result?.content[0]?.text).toBe("Tienes 0 tareas.");
  });
});

// Prueba 7 del plan: los datos ficticios solo se cargan si se piden expresamente con LOCAL_DEMO_DATA=true.
describe("datos ficticios al arrancar", () => {
  it("con LOCAL_DEMO_DATA=true el usuario local empieza con las tareas de ejemplo", async () => {
    const message = await listar(
      await arrancar({ LOCAL_OWNER_ID: LOCAL, LOCAL_DEMO_DATA: "true" }),
    );

    const [primeraLinea] = message.result?.content[0]?.text.split(/\r?\n/) ?? [];
    expect(primeraLinea).toBe("Tienes 7 tareas.");
  });

  it("con cualquier otro valor arranca sin tareas", async () => {
    const message = await listar(await arrancar({ LOCAL_OWNER_ID: LOCAL, LOCAL_DEMO_DATA: "1" }));

    expect(message.result?.content[0]?.text).toBe("Tienes 0 tareas.");
  });
});
