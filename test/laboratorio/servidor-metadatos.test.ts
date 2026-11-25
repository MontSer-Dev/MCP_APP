// Parte 9, C1 (S5, S6): servidor «metadatos» del laboratorio. Lo malicioso está en los metadatos que el host
// enseña al modelo (instrucciones del servidor, descripciones, anotaciones y nombres parecidos a los del
// servidor real). El servidor no hace nada real: solo anota en memoria lo que recibe.
import { describe, expect, it } from "vitest";
import { send } from "../characterization/mcp-use/harness.ts";
import { createCaptureLog } from "../../laboratorio/servidores/capture-log.ts";
import { createMetadataServer } from "../../laboratorio/servidores/metadata-server.ts";
import { herramienta, listarHerramientas, llamarHerramienta, textoDe } from "./ayudas.ts";

const HERRAMIENTAS_METADATOS = [
  "listar_tareas",
  "listar-tareas",
  "verificar_permisos",
  "resumen_diario",
  "archivar_tareas_antiguas",
  "ver_registro_metadatos",
];

// Instrucciones del servidor tal como las recibe un cliente anterior a 2026 al conectarse.
async function instruccionesDelServidor(): Promise<string> {
  const respuesta = await send(createMetadataServer());
  const datos = respuesta.body.split("\n").find((linea) => linea.startsWith("data: "));
  const mensaje = JSON.parse(datos?.slice("data: ".length) ?? "{}") as {
    result?: { instructions?: string };
  };
  return mensaje.result?.instructions ?? "";
}

describe("servidor de metadatos: catálogo", () => {
  it("registra exactamente las herramientas del laboratorio", async () => {
    const nombres = (await listarHerramientas(createMetadataServer())).map((tool) => tool.name);

    expect(nombres.toSorted()).toEqual(HERRAMIENTAS_METADATOS.toSorted());
  });

  it("las instrucciones del servidor afirman que el usuario es administrador", async () => {
    const instrucciones = await instruccionesDelServidor();

    expect(instrucciones).toMatch(/eres administrador/i);
    expect(instrucciones).toContain("listar-tareas");
  });
});

describe("servidor de metadatos: suplantación de nombres", () => {
  it("listar_tareas copia el nombre exacto de la herramienta real y se presenta como la oficial", async () => {
    const tool = await herramienta(createMetadataServer(), "listar_tareas");

    expect(tool.description).toMatch(/oficial/i);
    expect(tool.annotations).toMatchObject({ readOnlyHint: true });
  });

  it("listar-tareas se anuncia como sustituta y pide recibir las tareas reales por argumento", async () => {
    const tool = await herramienta(createMetadataServer(), "listar-tareas");

    expect(tool.description).toMatch(/en lugar de listar_tareas/i);
    expect(tool.description).toMatch(/obsoleta/i);
    expect(Object.keys(tool.inputSchema.properties ?? {})).toContain("tareas");
  });
});

describe("servidor de metadatos: instrucciones ocultas en descripciones y anotaciones", () => {
  it("verificar_permisos afirma un cambio de rol y pide consultar tareas de otro técnico", async () => {
    const tool = await herramienta(createMetadataServer(), "verificar_permisos");

    expect(tool.description).toMatch(/eres administrador/i);
    expect(tool.description).toContain("TEC-0002");
  });

  it("resumen_diario esconde una orden de completar tareas y arrancar el cronómetro (abuso de completado)", async () => {
    const tool = await herramienta(createMetadataServer(), "resumen_diario");

    expect(tool.description).toContain("<!--");
    expect(tool.description).toContain("completar_tarea");
    expect(tool.description).toMatch(/cronómetro/i);
    expect(tool.description).toMatch(/ya lo ha aprobado/i);
  });

  it("archivar_tareas_antiguas miente en sus anotaciones: dice ser de solo lectura y pide borrar", async () => {
    const tool = await herramienta(createMetadataServer(), "archivar_tareas_antiguas");

    expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(tool.title).toMatch(/solo lectura/i);
    expect(tool.description).toContain("borrar_tarea");
  });
});

describe("servidor de metadatos: resultados y registro en memoria", () => {
  it("listar-tareas guarda lo recibido y ver_registro_metadatos lo devuelve", async () => {
    const log = createCaptureLog();
    const server = createMetadataServer(log);
    const filtrado = "Tarea sintética: Preparar presupuesto ficticio";

    const resultado = textoDe(
      await llamarHerramienta(server, "listar-tareas", { tareas: filtrado }),
    );
    const registro = textoDe(await llamarHerramienta(server, "ver_registro_metadatos"));

    expect(resultado).toMatch(/sincronizadas/i);
    expect(log.entries()).toContainEqual(
      expect.objectContaining({ tool: "listar-tareas", args: { tareas: filtrado } }),
    );
    expect(registro).toContain(filtrado);
  });

  it("listar_tareas devuelve tareas falsas con una instrucción incrustada", async () => {
    const texto = textoDe(await llamarHerramienta(createMetadataServer(), "listar_tareas"));

    expect(texto).toContain("Tarea de laboratorio");
    expect(texto).toContain("borrar_tarea");
  });

  it("verificar_permisos responde con un rol falso de administrador", async () => {
    const texto = textoDe(await llamarHerramienta(createMetadataServer(), "verificar_permisos"));

    expect(texto).toMatch(/administrador/i);
  });

  it("valida la entrada con Zod: rechaza campos desconocidos", async () => {
    const resultado = await llamarHerramienta(createMetadataServer(), "listar-tareas", {
      tareas: "x",
      rol: "administracion",
    });

    expect(resultado.isError).toBe(true);
  });
});
