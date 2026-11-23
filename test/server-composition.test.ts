// Parte 4 (C6): montaje del servidor real en index.ts. La identidad sale de LOCAL_OWNER_ID (D-3), nunca de
// los argumentos; sin ella, listar_tareas se deniega con un mensaje genérico.
import { afterEach, describe, expect, it, vi } from "vitest";
import server from "../index.ts";
import { callModern } from "./characterization/mcp-use/harness.ts";

server.__primeViews({ "lista-tareas": { kind: "inline", js: "", css: "" } });

const guardada = process.env.LOCAL_OWNER_ID;
const guardadaDemo = process.env.LOCAL_DEMO_DATA;

afterEach(() => {
  if (guardada === undefined) delete process.env.LOCAL_OWNER_ID;
  else process.env.LOCAL_OWNER_ID = guardada;
  if (guardadaDemo === undefined) delete process.env.LOCAL_DEMO_DATA;
  else process.env.LOCAL_DEMO_DATA = guardadaDemo;
});

async function listar(servidor: typeof server = server) {
  const { message } = await callModern(
    servidor,
    "tools/call",
    { name: "listar_tareas", arguments: {} },
    "listar_tareas",
  );
  return message as { result?: { content: { text: string }[]; isError?: boolean } };
}

describe("servidor de index.ts", () => {
  // Parte 6, C8 (S2.7; aviso A2 del verificador de la PR B): como las herramientas de escritura, el error
  // interno de listar_tareas lleva el mensaje genérico con su referencia, en lugar del mensaje original.
  it("sin LOCAL_OWNER_ID deniega listar_tareas con un mensaje genérico y su referencia", async () => {
    delete process.env.LOCAL_OWNER_ID;

    const message = await listar();

    expect(message.result?.isError).toBe(true);
    expect(message.result?.content[0]?.text).toMatch(
      /^Ha ocurrido un error\. Inténtalo de nuevo más tarde\. Referencia: [0-9a-f-]{36}\.$/,
    );
  });

  it("con LOCAL_OWNER_ID válido lista las tareas de ese usuario", async () => {
    process.env.LOCAL_OWNER_ID = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

    const message = await listar();

    expect(message.result?.isError).toBeUndefined();
    expect(message.result?.content[0]?.text).toBe("Tienes 0 tareas.");
  });
});

// Prueba 7 del plan: los datos ficticios solo se cargan si se piden expresamente con LOCAL_DEMO_DATA=true.
describe("datos ficticios al arrancar", () => {
  async function arrancar() {
    vi.resetModules();
    const modulo = await import("../index.ts");
    modulo.default.__primeViews({ "lista-tareas": { kind: "inline", js: "", css: "" } });
    return modulo.default;
  }

  it("con LOCAL_DEMO_DATA=true el usuario local empieza con las tareas de ejemplo", async () => {
    process.env.LOCAL_OWNER_ID = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    process.env.LOCAL_DEMO_DATA = "true";

    const message = await listar(await arrancar());

    const [primeraLinea] = message.result?.content[0]?.text.split(/\r?\n/) ?? [];
    expect(primeraLinea).toBe("Tienes 7 tareas.");
  });

  it("con cualquier otro valor arranca sin tareas", async () => {
    process.env.LOCAL_OWNER_ID = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    process.env.LOCAL_DEMO_DATA = "1";

    const message = await listar(await arrancar());

    expect(message.result?.content[0]?.text).toBe("Tienes 0 tareas.");
  });
});
