// Parte 5, prueba 1 del plan: «crear_tarea: caso válido y errores controlados ante datos inválidos».
// crear_tarea es visible para el modelo y para la App (S1). El servidor pone el id, el estado, las fechas y
// el propietario; la entrada no los admite. Los errores no dejan ninguna tarea creada.
import { describe, expect, it } from "vitest";
import type { TaskService } from "../../src/domain/task-service.ts";
import { crearTareaSalida, errorHerramienta } from "../../src/mcp/contracts.ts";
import { registerCreateTask } from "../../src/mcp/tools/create-task.ts";
import { ANA, llamar, montar, nuevoServicio, tecnico, texto } from "./tool-harness.ts";

function crear(service: TaskService, args: Record<string, unknown>) {
  return llamar(montar(service, [registerCreateTask]), "crear_tarea", args);
}

async function totalDe(service: TaskService): Promise<number> {
  return (await service.listTasks(tecnico(ANA), {})).total;
}

// Título, prioridad y fecha límite son obligatorios; el resto de las pruebas parte de esta base válida.
const OBLIG = { prioridad: "media", fecha_limite: "2030-01-15" } as const;

describe("prueba 1: crear_tarea crea una tarea válida", () => {
  it("devuelve la tarea creada con el contrato público, pendiente y con id del servidor", async () => {
    const service = nuevoServicio();

    const resultado = await crear(service, {
      titulo: "Comprar pan",
      descripcion: "Integral",
      prioridad: "alta",
      fecha_limite: "2026-12-05",
    });

    expect(resultado.isError).toBeUndefined();
    const { tarea } = crearTareaSalida.parse(resultado.structuredContent);
    expect(tarea).toMatchObject({
      titulo: "Comprar pan",
      descripcion: "Integral",
      prioridad: "alta",
      estado: "pendiente",
      fecha_limite: "2026-12-05",
    });
  });

  it("la tarea queda guardada para el usuario del contexto del servidor", async () => {
    const service = nuevoServicio();

    const resultado = await crear(service, { ...OBLIG, titulo: "Comprar pan" });

    const { tarea } = crearTareaSalida.parse(resultado.structuredContent);
    const guardada = await service.getTask(tecnico(ANA), tarea.id);
    expect(guardada.title).toBe("Comprar pan");
    expect(guardada.ownerId).toBe(ANA);
  });

  it.each([
    ["prioridad", { titulo: "Comprar pan", fecha_limite: "2030-01-15" }],
    ["fecha límite", { titulo: "Comprar pan", prioridad: "media" }],
  ])("sin %s responde con error y no crea nada", async (_campo, args) => {
    const service = nuevoServicio();

    const resultado = await crear(service, args);

    expect(resultado.isError).toBe(true);
    expect(await totalDe(service)).toBe(0);
  });

  it("el resumen para el modelo confirma la creación", async () => {
    const resultado = await crear(nuevoServicio(), {
      ...OBLIG,
      titulo: "Comprar pan",
      prioridad: "alta",
    });

    expect(texto(resultado)).toContain("Tarea creada:");
    expect(texto(resultado)).toContain("Comprar pan");
  });
});

describe("prueba 1: errores controlados ante datos inválidos", () => {
  it.each([
    ["título vacío", { ...OBLIG, titulo: "   " }],
    ["título de 121 caracteres", { ...OBLIG, titulo: "a".repeat(121) }],
    ["prioridad fuera de la lista", { ...OBLIG, titulo: "Comprar pan", prioridad: "urgente" }],
    ["fecha que no existe", { ...OBLIG, titulo: "Comprar pan", fecha_limite: "2026-02-30" }],
    [
      "descripción de 1001 caracteres",
      { ...OBLIG, titulo: "Comprar pan", descripcion: "a".repeat(1001) },
    ],
    [
      "un id puesto por el cliente",
      { ...OBLIG, titulo: "Comprar pan", id: "3f8b5a2e-6c1d-4e9a-8b7f-2d4c6e8a0b1c" },
    ],
    ["un estado puesto por el cliente", { ...OBLIG, titulo: "Comprar pan", estado: "completada" }],
    ["un propietario puesto por el cliente", { ...OBLIG, titulo: "Comprar pan", propietario: ANA }],
  ])("%s: responde con error y no crea nada", async (_caso, args) => {
    const service = nuevoServicio();

    const resultado = await crear(service, args);

    expect(resultado.isError).toBe(true);
    expect(await totalDe(service)).toBe(0);
  });

  it("al llegar a 500 tareas responde limite_alcanzado con un mensaje que dice qué pasa", async () => {
    const service = nuevoServicio();
    for (let i = 1; i <= 500; i++)
      await service.createTask(tecnico(ANA), { title: `Tarea ${String(i)}` });

    const resultado = await crear(service, { ...OBLIG, titulo: "Una más" });

    expect(resultado.isError).toBe(true);
    expect(errorHerramienta.parse(resultado.structuredContent)).toEqual({
      codigo: "limite_alcanzado",
      mensaje: "Has llegado al máximo de 500 tareas.",
    });
    expect(await totalDe(service)).toBe(500);
  });

  it("un fallo inesperado responde error_interno sin el detalle", async () => {
    const service = nuevoServicio();
    const roto: TaskService = {
      ...service,
      createTask: () => Promise.reject(new Error("conexión rechazada en 10.0.0.5")),
    };

    const resultado = await crear(roto, { ...OBLIG, titulo: "Comprar pan" });

    expect(resultado.isError).toBe(true);
    expect(errorHerramienta.parse(resultado.structuredContent).codigo).toBe("error_interno");
    expect(JSON.stringify(resultado)).not.toContain("10.0.0.5");
  });
});
