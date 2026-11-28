// Parte 7, C6 (S3.6): «Abuso (BOLA): con el token de pepe, ninguna herramienta permite leer o modificar
// tareas de luis.» Prueba de extremo a extremo contra el servidor real de index.ts, con dos tokens del
// emisor de prueba. Las personas, los títulos y los identificadores son sintéticos.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TaskServer } from "../../src/mcp/tool-scopes.ts";
import { callModern } from "../characterization/mcp-use/harness.ts";
import { conToken, entornoOAuthDePrueba } from "./protected-server.ts";

const PEPE = "sintetico-pepe";
const LUIS = "sintetico-luis";
const TITULO_DE_LUIS = "Plan sintetico de luis";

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

interface Resultado {
  result?: {
    content: { text: string }[];
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
  };
}

async function llamar(
  servidor: TaskServer,
  name: string,
  args: Record<string, unknown>,
  sub: string,
): Promise<Resultado> {
  const { message } = await callModern(
    servidor,
    "tools/call",
    { name, arguments: args },
    name,
    conToken(undefined, sub),
  );
  return message;
}

const texto = (resultado: Resultado) => resultado.result?.content[0]?.text ?? "";

// Luis crea una tarea; se devuelve su identificador.
async function tareaDeLuis(servidor: TaskServer): Promise<string> {
  const creada = await llamar(
    servidor,
    "crear_tarea",
    { titulo: TITULO_DE_LUIS, prioridad: "media", fecha_limite: "2030-01-15" },
    LUIS,
  );
  const tarea = creada.result?.structuredContent?.tarea as { id: string };
  return tarea.id;
}

// Lo que luis ve de su tarea después del ataque: sigue ahí, sin cambios y pendiente.
async function comprobarIntacta(servidor: TaskServer, id: string): Promise<void> {
  const lista = await llamar(servidor, "listar_tareas", {}, LUIS);
  const tareas = lista.result?.structuredContent?.tareas as {
    id: string;
    titulo: string;
    estado: string;
  }[];

  expect(tareas).toEqual([
    expect.objectContaining({ id, titulo: TITULO_DE_LUIS, estado: "pendiente" }),
  ]);
}

describe("C6: con el token de pepe, ninguna herramienta lee ni modifica tareas de luis", () => {
  it("listar_tareas no muestra la tarea de luis", async () => {
    const servidor = await arrancar();
    await tareaDeLuis(servidor);

    const lista = await llamar(servidor, "listar_tareas", {}, PEPE);

    expect(texto(lista).split(/\r?\n/)[0]).toBe("Tienes 0 tareas.");
    expect(JSON.stringify(lista)).not.toContain(TITULO_DE_LUIS);
  });

  it.each([
    ["editar_tarea", (id: string) => ({ id, titulo: "Cambiado por pepe" })],
    ["completar_tarea", (id: string) => ({ id, estado: "completada" })],
    ["borrar_tarea (pedir permiso)", (id: string) => ({ id })],
  ])("%s falla igual que con una tarea que no existe y no toca la de luis", async (caso, args) => {
    const servidor = await arrancar();
    const id = await tareaDeLuis(servidor);
    const herramienta = caso.split(" ")[0] ?? caso;

    const ajena = await llamar(servidor, herramienta, args(id), PEPE);
    const inexistente = await llamar(servidor, herramienta, args(randomUUID()), PEPE);

    expect(ajena.result?.isError).toBe(true);
    // Mismo resultado que una tarea inexistente: pepe no puede saber si la tarea de luis existe.
    expect(ajena.result).toEqual(inexistente.result);
    expect(JSON.stringify(ajena)).not.toContain(TITULO_DE_LUIS);
    await comprobarIntacta(servidor, id);
    // Control positivo: la misma llamada es válida para su dueño. Así el fallo de pepe se debe a la
    // autorización y no a unos argumentos mal formados.
    // Completar exige haber empezado la tarea (cierre de la Parte 13): luis la empieza y la para antes.
    if (herramienta === "completar_tarea") {
      await llamar(servidor, "iniciar_tarea", { tarea_id: id }, LUIS);
      await llamar(servidor, "parar_tarea", { tarea_id: id }, LUIS);
    }
    const propia = await llamar(servidor, herramienta, args(id), LUIS);
    expect(propia.result?.isError).toBeUndefined();
  });

  it("borrar_tarea no acepta el permiso que obtuvo luis", async () => {
    const servidor = await arrancar();
    const id = await tareaDeLuis(servidor);
    const paso1 = await llamar(servidor, "borrar_tarea", { id }, LUIS);
    const confirmacion = paso1.result?.structuredContent?.confirmacion as string;

    const robado = await llamar(servidor, "borrar_tarea", { id, confirmacion }, PEPE);
    const inventado = await llamar(
      servidor,
      "borrar_tarea",
      { id, confirmacion: "A".repeat(43) },
      PEPE,
    );

    expect(robado.result?.isError).toBe(true);
    expect(robado.result).toEqual(inventado.result);
    await comprobarIntacta(servidor, id);
  });
});
