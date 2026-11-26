// Parte 5, prueba 2 del plan: «completar_tarea: cambio de estado en ambos sentidos». Visible para el modelo y
// para la App (S1): es una escritura de bajo impacto y reversible (refuerzo V3). Idempotente (Parte 3, C11).
import { describe, expect, it } from "vitest";
import type { TaskService } from "../../src/domain/task-service.ts";
import { completarTareaSalida, errorHerramienta } from "../../src/mcp/contracts.ts";
import { registerCompleteTask } from "../../src/mcp/tools/complete-task.ts";
import { ANA, llamar, montar, nuevoServicio, OTRO, tecnico, texto } from "./tool-harness.ts";

const INEXISTENTE = "3f8b5a2e-6c1d-4e9a-8b7f-2d4c6e8a0b1c";

function completar(service: TaskService, args: Record<string, unknown>) {
  return llamar(montar(service, [registerCompleteTask]), "completar_tarea", args);
}

async function conTarea() {
  const service = nuevoServicio();
  const tarea = await service.createTask(tecnico(ANA), { title: "Comprar pan" });
  return { service, id: tarea.id };
}

describe("prueba 2: completar_tarea cambia el estado en ambos sentidos", () => {
  it("de pendiente a completada, y queda guardado", async () => {
    const { service, id } = await conTarea();

    const resultado = await completar(service, { id, estado: "completada" });

    expect(completarTareaSalida.parse(resultado.structuredContent).tarea.estado).toBe("completada");
    expect((await service.getTask(tecnico(ANA), id)).status).toBe("completada");
    expect(texto(resultado)).toContain("Tarea completada:");
  });

  it("de completada a pendiente, y queda guardado", async () => {
    const { service, id } = await conTarea();
    await service.setStatus(tecnico(ANA), id, "completada");

    const resultado = await completar(service, { id, estado: "pendiente" });

    expect(completarTareaSalida.parse(resultado.structuredContent).tarea.estado).toBe("pendiente");
    expect((await service.getTask(tecnico(ANA), id)).status).toBe("pendiente");
    expect(texto(resultado)).toContain("Tarea marcada como pendiente:");
  });

  it("completar dos veces deja el mismo estado y no falla (idempotente)", async () => {
    const { service, id } = await conTarea();

    await completar(service, { id, estado: "completada" });
    const segunda = await completar(service, { id, estado: "completada" });

    expect(segunda.isError).toBeUndefined();
    expect((await service.getTask(tecnico(ANA), id)).status).toBe("completada");
  });
});

describe("prueba 2: errores controlados", () => {
  it("una tarea que no existe responde no_encontrada", async () => {
    const { service } = await conTarea();

    const resultado = await completar(service, { id: INEXISTENTE, estado: "completada" });

    expect(errorHerramienta.parse(resultado.structuredContent)).toEqual({
      codigo: "no_encontrada",
      mensaje: "La tarea no existe.",
    });
  });

  it.each([
    ["un id que no es UUID v4", { id: "42", estado: "completada" }],
    ["un estado fuera de la lista", { estado: "borrada" }],
    ["sin estado", {}],
    ["un campo de más", { estado: "completada", titulo: "Hackeada" }],
  ])("%s: responde con error y no cambia la tarea", async (_caso, cambios) => {
    const { service, id } = await conTarea();

    const resultado = await completar(service, { id, ...cambios });

    expect(resultado.isError).toBe(true);
    const tarea = await service.getTask(tecnico(ANA), id);
    expect(tarea.status).toBe("pendiente");
    expect(tarea.title).toBe("Comprar pan");
  });
});

// Aviso R3-complete-owner-isolation-unproved (revisión de la PR A): una tarea de otro propietario, pedida por
// MCP, responde «no encontrada» y no cambia. C6 lo amplía a las cuatro herramientas.
describe("prueba 2: completar_tarea solo sobre tareas propias", () => {
  it("la tarea de otro propietario responde no_encontrada y no cambia", async () => {
    const service = nuevoServicio();
    const ajena = await service.createTask(tecnico(OTRO), { title: "Tarea ajena" });

    const resultado = await completar(service, { id: ajena.id, estado: "completada" });

    expect(errorHerramienta.parse(resultado.structuredContent).codigo).toBe("no_encontrada");
    expect((await service.getTask(tecnico(OTRO), ajena.id)).status).toBe("pendiente");
  });
});
