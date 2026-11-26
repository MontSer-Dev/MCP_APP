// Parte 5, C4: editar_tarea, solo para la App (S1: «editar_tarea: solo App.»). Prueba 3 dividida (H2): el
// servidor declara visibility ["app"] y el host es quien la oculta al modelo (se comprueba a mano en C11).
// Cambia título, descripción, prioridad o fecha límite con las reglas de crear_tarea; el estado no.
import { describe, expect, it } from "vitest";
import type { TaskService } from "../../src/domain/task-service.ts";
import { editarTareaSalida, errorHerramienta } from "../../src/mcp/contracts.ts";
import { registerEditTask } from "../../src/mcp/tools/edit-task.ts";
import { callModern } from "../characterization/mcp-use/harness.ts";
import { ANA, llamar, montar, nuevoServicio, OTRO, tecnico, texto } from "./tool-harness.ts";
import { conToken } from "../auth/protected-server.ts";

const INEXISTENTE = "3f8b5a2e-6c1d-4e9a-8b7f-2d4c6e8a0b1c";

function editar(service: TaskService, args: Record<string, unknown>) {
  return llamar(montar(service, [registerEditTask]), "editar_tarea", args);
}

async function conTarea() {
  const service = nuevoServicio();
  const tarea = await service.createTask(tecnico(ANA), {
    title: "Comprar pan",
    description: "Integral",
    priority: "media",
    dueDate: "2026-12-05",
  });
  return { service, id: tarea.id };
}

describe("C4: editar_tarea es solo para la App", () => {
  it("el servidor la declara con visibility app", async () => {
    const { message } = await callModern(
      montar(nuevoServicio(), [registerEditTask]),
      "tools/list",
      {},
      undefined,
      conToken(),
    );

    const { tools } = (message as { result: { tools: { name: string; _meta?: unknown }[] } })
      .result;
    expect(tools.find((tool) => tool.name === "editar_tarea")?._meta).toMatchObject({
      ui: { visibility: ["app"] },
    });
  });
});

describe("C4: editar_tarea cambia los campos editables", () => {
  it("cambia el título y la prioridad, y queda guardado", async () => {
    const { service, id } = await conTarea();

    const resultado = await editar(service, {
      id,
      titulo: "Comprar pan integral",
      prioridad: "alta",
    });

    const { tarea } = editarTareaSalida.parse(resultado.structuredContent);
    expect(tarea).toMatchObject({ titulo: "Comprar pan integral", prioridad: "alta" });
    const guardada = await service.getTask(tecnico(ANA), id);
    expect(guardada.title).toBe("Comprar pan integral");
    expect(guardada.priority).toBe("alta");
    expect(guardada.description).toBe("Integral");
    expect(texto(resultado)).toContain("Tarea editada:");
  });

  it("null vacía la descripción y la fecha límite", async () => {
    const { service, id } = await conTarea();

    await editar(service, { id, descripcion: null, fecha_limite: null });

    const guardada = await service.getTask(tecnico(ANA), id);
    expect(guardada.description).toBeNull();
    expect(guardada.dueDate).toBeNull();
  });
});

describe("C4: errores controlados de editar_tarea", () => {
  it.each([
    ["sin ningún cambio", {}],
    ["título vacío", { titulo: "   " }],
    ["título nulo", { titulo: null }],
    ["prioridad fuera de la lista", { prioridad: "urgente" }],
    ["el estado (se cambia con completar_tarea)", { estado: "completada" }],
    ["un propietario puesto por el cliente", { titulo: "Hackeada", propietario: OTRO }],
  ])("%s: responde con error y no cambia la tarea", async (_caso, cambios) => {
    const { service, id } = await conTarea();

    const resultado = await editar(service, { id, ...cambios });

    expect(resultado.isError).toBe(true);
    const tarea = await service.getTask(tecnico(ANA), id);
    expect(tarea.title).toBe("Comprar pan");
    expect(tarea.status).toBe("pendiente");
    expect(tarea.priority).toBe("media");
  });

  it("una tarea que no existe responde no_encontrada", async () => {
    const { service } = await conTarea();

    const resultado = await editar(service, { id: INEXISTENTE, titulo: "Otro" });

    expect(errorHerramienta.parse(resultado.structuredContent).codigo).toBe("no_encontrada");
  });
});

// Aviso R3-edit-set-values-unproved (revisión de la PR B): poner una descripción y una fecha nuevas, no solo
// vaciarlas.
describe("C4: editar_tarea pone valores nuevos", () => {
  it("cambia la descripción y la fecha límite por otras", async () => {
    const { service, id } = await conTarea();

    const resultado = await editar(service, {
      id,
      descripcion: "De centeno",
      fecha_limite: "2026-12-24",
    });

    expect(editarTareaSalida.parse(resultado.structuredContent).tarea).toMatchObject({
      descripcion: "De centeno",
      fecha_limite: "2026-12-24",
    });
    const guardada = await service.getTask(tecnico(ANA), id);
    expect(guardada.description).toBe("De centeno");
    expect(guardada.dueDate).toBe("2026-12-24");
    expect(guardada.title).toBe("Comprar pan");
  });
});
