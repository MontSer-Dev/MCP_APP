// Parte 7, C4 (S3.4: «Abuso: token con solo tareas:leer no puede escribir»; S4: scopes de mínimo
// privilegio). Cada herramienta declara su scope: listar_tareas pide tareas:leer y las cuatro de escritura,
// tareas:escribir. La comprobación la hace mcp-use antes de llamar a la herramienta.
import { describe, expect, it } from "vitest";
import { registerCompleteTask } from "../../src/mcp/tools/complete-task.ts";
import { registerCreateTask } from "../../src/mcp/tools/create-task.ts";
import { registerDeleteTask } from "../../src/mcp/tools/delete-task.ts";
import { registerEditTask } from "../../src/mcp/tools/edit-task.ts";
import { registerListTasks } from "../../src/mcp/tools/list-tasks.ts";
import { InMemoryAuditLog } from "../../src/persistence/in-memory-audit-log.ts";
import { createDeletePermits } from "../../src/security/delete-permits.ts";
import { callModern } from "../characterization/mcp-use/harness.ts";
import { ANA, nuevoServicio, tecnico } from "../mcp/tool-harness.ts";
import { conToken, servidorProtegido } from "./protected-server.ts";

async function escenario() {
  const taskService = nuevoServicio();
  const tarea = await taskService.createTask(tecnico(ANA), { title: "Existente" });
  const server = servidorProtegido();
  const deps = {
    taskService,
    currentActor: () => Promise.resolve(tecnico(ANA)),
    audit: new InMemoryAuditLog(),
  };
  registerListTasks(server, deps);
  registerCreateTask(server, deps);
  registerCompleteTask(server, deps);
  registerEditTask(server, deps);
  registerDeleteTask(server, { ...deps, permits: createDeletePermits() });
  server.__primeViews({
    "lista-tareas": { kind: "inline", js: "", css: "" },
    "mi-trabajo": { kind: "inline", js: "", css: "" },
    "mi-equipo": { kind: "inline", js: "", css: "" },
    "informe-mensual": { kind: "inline", js: "", css: "" },
    "resumen-tareas": { kind: "inline", js: "", css: "" },
  });
  return { server, taskService, tarea };
}

const ESCRITURAS = [
  ["crear_tarea", () => ({ titulo: "Nueva", prioridad: "media", fecha_limite: "2030-01-15" })],
  ["completar_tarea", (id: string) => ({ id, estado: "completada" })],
  ["editar_tarea", (id: string) => ({ id, titulo: "Cambiada" })],
  ["borrar_tarea", (id: string) => ({ id })],
] as const;

describe("C4: scopes por herramienta", () => {
  it("con solo tareas:leer, listar_tareas funciona", async () => {
    const { server } = await escenario();

    const { status, message } = await callModern(
      server,
      "tools/call",
      { name: "listar_tareas", arguments: {} },
      "listar_tareas",
      conToken("tareas:leer"),
    );

    expect(status).toBe(200);
    expect(message).toMatchObject({ result: { structuredContent: { total: 1 } } });
  });

  it.each(ESCRITURAS)(
    "con solo tareas:leer, %s se rechaza por scope insuficiente y no cambia nada",
    async (herramienta, args) => {
      const { server, taskService, tarea } = await escenario();

      const respuesta = await callModern(
        server,
        "tools/call",
        { name: herramienta, arguments: args(tarea.id) },
        herramienta,
        conToken("tareas:leer"),
      );

      expect(JSON.stringify(respuesta.message)).toContain("insufficient_scope");
      expect(respuesta.message).not.toHaveProperty("result.structuredContent");
      const page = await taskService.listTasks(tecnico(ANA), {});
      expect(page.tasks).toEqual([tarea]);
    },
  );

  it("con solo tareas:escribir, listar_tareas se rechaza por scope insuficiente", async () => {
    const { server } = await escenario();

    const respuesta = await callModern(
      server,
      "tools/call",
      { name: "listar_tareas", arguments: {} },
      "listar_tareas",
      conToken("tareas:escribir"),
    );

    expect(JSON.stringify(respuesta.message)).toContain("insufficient_scope");
    expect(respuesta.message).not.toHaveProperty("result.structuredContent");
  });

  it("control positivo: con tareas:escribir, crear_tarea crea la tarea", async () => {
    const { server, taskService } = await escenario();

    await callModern(
      server,
      "tools/call",
      {
        name: "crear_tarea",
        arguments: { titulo: "Nueva", prioridad: "media", fecha_limite: "2030-01-15" },
      },
      "crear_tarea",
      conToken("tareas:escribir"),
    );

    expect((await taskService.listTasks(tecnico(ANA), {})).total).toBe(2);
  });

  it("anuncia el scope de cada herramienta en tools/list", async () => {
    const { server } = await escenario();

    const { message } = await callModern(server, "tools/list", {}, undefined, conToken());
    const tools = (message as { result: { tools: { name: string; _meta?: unknown }[] } }).result
      .tools;
    const scopes = Object.fromEntries(
      tools.map((tool) => [tool.name, JSON.stringify(tool._meta ?? {})]),
    );

    expect(scopes.listar_tareas).toContain("tareas:leer");
    for (const [herramienta] of ESCRITURAS)
      expect(scopes[herramienta]).toContain("tareas:escribir");
  });
});
