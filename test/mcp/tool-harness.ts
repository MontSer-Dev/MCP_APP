// Ayudas compartidas por las pruebas de las herramientas de escritura (Parte 5): un servicio del dominio en
// memoria, un servidor con las herramientas indicadas y una llamada tools/call por el cliente de la Parte 1.
import { conToken, servidorProtegido } from "../auth/protected-server.ts";
import type { AuditLog } from "../../src/domain/audit-log.ts";
import {
  createTaskService,
  type TaskActor,
  type TaskService,
} from "../../src/domain/task-service.ts";
import type { TaskToolDeps } from "../../src/mcp/tools/deps.ts";
import type { InternalLog } from "../../src/observability/internal-log.ts";
import type { ChangeEvent } from "../../src/domain/audit-changes.ts";
import {
  newBlock,
  newBudget,
  newClient,
  newProject,
  newSubclient,
} from "../../src/domain/catalog/entities.ts";
import { InMemoryCatalogRepository } from "../../src/persistence/in-memory-catalog-repository.ts";
import { InMemoryAuditLog } from "../../src/persistence/in-memory-audit-log.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { authorize } from "../../src/security/authorization.ts";
import { callModern } from "../characterization/mcp-use/harness.ts";
import type { CurrentActor, TaskServer } from "../../src/mcp/tool-scopes.ts";

export const ANA = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
export const OTRO = "1111aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
export const AHORA = new Date("2026-11-22T10:00:00.000Z");

// Actor con rol de técnico: lo que las pruebas de tareas propias pasan al servicio.
export const tecnico = (id: string): TaskActor => ({ id, role: "tecnico" });
export const mesAbierto = (): Promise<boolean> => Promise.resolve(true);

export type { TaskToolDeps };

export type Registrar = (server: TaskServer, deps: TaskToolDeps) => unknown;

export function nuevoServicio(): TaskService {
  return createTaskService({
    authorize,
    isMonthOpen: mesAbierto,
    repository: new InMemoryTaskRepository(),
    now: () => AHORA,
  });
}

// Parte 12 (S5): catálogo sintético en memoria y un servicio de tareas que lo usa.
export const CAT = {
  clienteA: "a1000000-0000-4000-8000-000000000001",
  clienteB: "a1000000-0000-4000-8000-000000000002",
  subclienteA: "a2000000-0000-4000-8000-000000000001",
  subclienteB: "a2000000-0000-4000-8000-000000000002",
  presupuestoA: "a3000000-0000-4000-8000-000000000001",
  presupuestoB: "a3000000-0000-4000-8000-000000000002",
  proyecto: "a4000000-0000-4000-8000-000000000001",
  bloque: "a5000000-0000-4000-8000-000000000001",
} as const;

export async function nuevoServicioConCatalogo(): Promise<TaskService> {
  const catalog = new InMemoryCatalogRepository();
  const evento: ChangeEvent = {
    occurredAt: AHORA,
    actor: ANA,
    action: "crear",
    resourceType: "cliente",
    resource: null,
    before: null,
    after: null,
    reason: null,
    correlation: null,
  };
  await catalog.insertAudited("cliente", newClient(CAT.clienteA, "Cliente Alfa", AHORA), evento);
  await catalog.insertAudited("cliente", newClient(CAT.clienteB, "Cliente Beta", AHORA), evento);
  await catalog.insertAudited(
    "subcliente",
    newSubclient(CAT.subclienteA, CAT.clienteA, "Sub Alfa", AHORA),
    evento,
  );
  await catalog.insertAudited(
    "subcliente",
    newSubclient(CAT.subclienteB, CAT.clienteB, "Sub Beta", AHORA),
    evento,
  );
  await catalog.insertBudgetAudited(
    newBudget(CAT.presupuestoA, "P-001", CAT.clienteA, null, AHORA),
    evento,
  );
  await catalog.insertBudgetAudited(
    newBudget(CAT.presupuestoB, "P-002", CAT.clienteB, null, AHORA),
    evento,
  );
  await catalog.insertAudited(
    "proyecto",
    newProject(CAT.proyecto, "Proyecto Uno", null, AHORA),
    evento,
  );
  await catalog.insertAudited(
    "bloque",
    newBlock(CAT.bloque, "Taller", "Bloque Uno", AHORA),
    evento,
  );
  return createTaskService({
    authorize,
    isMonthOpen: mesAbierto,
    repository: new InMemoryTaskRepository(),
    catalog,
    now: () => AHORA,
  });
}

// Servidor con las herramientas indicadas; la identidad del contexto del servidor es ANA salvo que se diga.
// La auditoría (Parte 6, C9) va en memoria salvo que la prueba pase la suya; `currentActor` e
// `internalLog` permiten simular una identidad que falla y capturar el registro interno.
export function montar(
  taskService: TaskService,
  registrars: readonly Registrar[],
  subject: string = ANA,
  audit: AuditLog = new InMemoryAuditLog(),
  currentActor: CurrentActor = () => Promise.resolve(tecnico(subject)),
  internalLog?: InternalLog,
): TaskServer {
  // Parte 7 (C4): las herramientas declaran scopes, que mcp-use solo admite con OAuth. El token de cada
  // llamada (`llamar`) es válido y lleva los dos scopes; la identidad y el rol siguen saliendo de `currentActor`.
  const server = servidorProtegido();
  for (const registrar of registrars)
    registrar(server, {
      taskService,
      currentActor,
      audit,
      ...(internalLog === undefined ? {} : { internalLog }),
    });
  // Vista vacía ya «construida» (como en la Parte 1): listar_tareas lleva widget y mcp-use falla al montar
  // si la vista no está preparada. No afecta a las herramientas sin widget.
  server.__primeViews({
    "lista-tareas": { kind: "inline", js: "", css: "" },
    "mi-trabajo": { kind: "inline", js: "", css: "" },
    "mi-equipo": { kind: "inline", js: "", css: "" },
  });
  return server;
}

export interface ResultadoHerramienta {
  readonly content: { readonly type: string; readonly text: string }[];
  readonly structuredContent?: unknown;
  readonly isError?: boolean;
}

export async function llamar(
  server: TaskServer,
  name: string,
  args: Record<string, unknown>,
): Promise<ResultadoHerramienta> {
  const { message } = await callModern(
    server,
    "tools/call",
    { name, arguments: args },
    name,
    conToken(),
  );
  const result = (message as { result?: ResultadoHerramienta }).result;
  if (result === undefined) throw new Error(`Sin resultado de ${name}: ${JSON.stringify(message)}`);
  return result;
}

export function texto(resultado: ResultadoHerramienta): string {
  return resultado.content.map((parte) => parte.text).join("\n");
}
