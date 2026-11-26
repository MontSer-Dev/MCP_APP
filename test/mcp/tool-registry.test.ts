// Parte 5, C0 (AM-17, tool shadowing): mcp-use acepta dos herramientas con el mismo nombre y se queda con la
// última (caracterización MCP-004). El registro propio lo impide: un nombre repetido en el mismo servidor
// falla al arrancar, en lugar de sustituir en silencio a la herramienta revisada.
import { MCPServer } from "mcp-use";
import { describe, expect, it } from "vitest";
import { createTaskService } from "../../src/domain/task-service.ts";
import { claimToolName } from "../../src/mcp/tool-registry.ts";
import { servidorProtegido } from "../auth/protected-server.ts";
import { registerListTasks } from "../../src/mcp/tools/list-tasks.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { authorize } from "../../src/security/authorization.ts";
import { SERVER_INFO } from "../characterization/mcp-use/harness.ts";

const deps = () => ({
  taskService: createTaskService({
    authorize,
    isMonthOpen: () => Promise.resolve(true),
    auditChanges: new InMemoryAuditChanges(),
    repository: new InMemoryTaskRepository(),
  }),
  currentActor: () =>
    Promise.resolve({ id: "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", role: "tecnico" as const }),
});

describe("C0: registro de herramientas sin nombres repetidos", () => {
  it("un nombre repetido en el mismo servidor falla", () => {
    const server = new MCPServer(SERVER_INFO);
    claimToolName(server, "crear_tarea");

    expect(() => {
      claimToolName(server, "crear_tarea");
    }).toThrow("Herramienta duplicada: crear_tarea");
  });

  it("el mismo nombre en servidores distintos no choca", () => {
    claimToolName(new MCPServer(SERVER_INFO), "crear_tarea");

    expect(() => {
      claimToolName(new MCPServer(SERVER_INFO), "crear_tarea");
    }).not.toThrow();
  });

  it("registrar listar_tareas dos veces en el mismo servidor falla", () => {
    const server = servidorProtegido();
    registerListTasks(server, deps());

    expect(() => registerListTasks(server, deps())).toThrow("Herramienta duplicada: listar_tareas");
  });
});
