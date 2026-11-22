// Ayudas compartidas por las pruebas de las herramientas de escritura (Parte 5): un servicio del dominio en
// memoria, un servidor con las herramientas indicadas y una llamada tools/call por el cliente de la Parte 1.
import { MCPServer } from "mcp-use";
import { createTaskService, type TaskService } from "../../src/domain/task-service.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { ownerOnlyPolicy } from "../../src/security/authorization.ts";
import { callModern, SERVER_INFO } from "../characterization/mcp-use/harness.ts";

export const ANA = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
export const OTRO = "1111aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
export const AHORA = new Date("2026-11-22T10:00:00.000Z");

export interface TaskToolDeps {
  readonly taskService: TaskService;
  readonly currentSubject: () => string;
}

export type Registrar = (server: MCPServer, deps: TaskToolDeps) => unknown;

export function nuevoServicio(): TaskService {
  return createTaskService({
    authorizer: ownerOnlyPolicy,
    repository: new InMemoryTaskRepository(),
    now: () => AHORA,
  });
}

// Servidor con las herramientas indicadas; la identidad del contexto del servidor es ANA salvo que se diga.
export function montar(
  taskService: TaskService,
  registrars: readonly Registrar[],
  subject: string = ANA,
): MCPServer {
  const server = new MCPServer(SERVER_INFO);
  for (const registrar of registrars)
    registrar(server, { taskService, currentSubject: () => subject });
  return server;
}

export interface ResultadoHerramienta {
  readonly content: { readonly type: string; readonly text: string }[];
  readonly structuredContent?: unknown;
  readonly isError?: boolean;
}

export async function llamar(
  server: MCPServer,
  name: string,
  args: Record<string, unknown>,
): Promise<ResultadoHerramienta> {
  const { message } = await callModern(server, "tools/call", { name, arguments: args }, name);
  const result = (message as { result?: ResultadoHerramienta }).result;
  if (result === undefined) throw new Error(`Sin resultado de ${name}: ${JSON.stringify(message)}`);
  return result;
}

export function texto(resultado: ResultadoHerramienta): string {
  return resultado.content.map((parte) => parte.text).join("\n");
}
