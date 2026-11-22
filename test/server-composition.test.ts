// Parte 4 (C6): montaje del servidor real en index.ts. La identidad sale de LOCAL_OWNER_ID (D-3), nunca de
// los argumentos; sin ella, listar_tareas se deniega con un mensaje genérico.
import { afterEach, describe, expect, it } from "vitest";
import server from "../index.ts";
import { callModern } from "./characterization/mcp-use/harness.ts";

server.__primeViews({ "lista-tareas": { kind: "inline", js: "", css: "" } });

const guardada = process.env.LOCAL_OWNER_ID;

afterEach(() => {
  if (guardada === undefined) delete process.env.LOCAL_OWNER_ID;
  else process.env.LOCAL_OWNER_ID = guardada;
});

async function listar() {
  const { message } = await callModern(
    server,
    "tools/call",
    { name: "listar_tareas", arguments: {} },
    "listar_tareas",
  );
  return message as { result?: { content: { text: string }[]; isError?: boolean } };
}

describe("servidor de index.ts", () => {
  it("sin LOCAL_OWNER_ID deniega listar_tareas con un mensaje genérico", async () => {
    delete process.env.LOCAL_OWNER_ID;

    const message = await listar();

    expect(message.result?.isError).toBe(true);
    expect(message.result?.content).toEqual([
      { type: "text", text: "El servidor no está configurado." },
    ]);
  });

  it("con LOCAL_OWNER_ID válido lista las tareas de ese usuario", async () => {
    process.env.LOCAL_OWNER_ID = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

    const message = await listar();

    expect(message.result?.isError).toBeUndefined();
    expect(message.result?.content[0]?.text).toBe("Tienes 0 tareas.");
  });
});
