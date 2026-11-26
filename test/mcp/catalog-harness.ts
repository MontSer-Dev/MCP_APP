// Ayudas comunes de las pruebas de las herramientas de catálogos y presupuestos (Parte 11, T7): un «mundo»
// con repositorio en memoria y servicios reales, y un servidor con las cuatro herramientas cuyo llamante
// tiene el rol indicado. La autorización es la función `authorize` real; solo las PRUEBAS la importan.
import type { AuditLog } from "../../src/domain/audit-log.ts";
import type { Role } from "../../src/domain/authorization.ts";
import { createBudgetService } from "../../src/domain/catalog/budget-service.ts";
import { createCatalogService } from "../../src/domain/catalog/catalog-service.ts";
import type { HoursOwnerKind, HoursUsage } from "../../src/domain/catalog/catalog-repository.ts";
import type { BudgetToolDeps, CatalogToolDeps } from "../../src/mcp/tools/deps.ts";
import { registerListBudgets } from "../../src/mcp/tools/list-budgets.ts";
import { registerManageBudgets } from "../../src/mcp/tools/manage-budgets.ts";
import { registerManageCatalog } from "../../src/mcp/tools/manage-catalog.ts";
import { registerSearchClients } from "../../src/mcp/tools/search-clients.ts";
import type { TaskServer } from "../../src/mcp/tool-scopes.ts";
import type { InternalLog } from "../../src/observability/internal-log.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryAuditLog } from "../../src/persistence/in-memory-audit-log.ts";
import { InMemoryCatalogRepository } from "../../src/persistence/in-memory-catalog-repository.ts";
import { authorize } from "../../src/security/authorization.ts";
import { createDeletePermits, type DeletePermits } from "../../src/security/delete-permits.ts";
import { callModern } from "../characterization/mcp-use/harness.ts";
import { conToken, servidorProtegido } from "../auth/protected-server.ts";
import { AHORA, llamar } from "./tool-harness.ts";

export { AHORA, llamar };

// Identificadores internos sintéticos de quien llama (nunca deben salir hacia el modelo).
export const ADMIN_ID = "5a1c9e3b-7d24-4f68-b0a1-3c9d8e2f4a61";
export const TECNICO_ID = "8e4b2d7a-1c53-4a96-9d0e-6f3a7b1c5d82";
export const ID_AJENO = "2f7d9c1e-4b86-4e3a-a5d0-9c1b3e7f6a48";

export const ROLES_CONOCIDOS: readonly Role[] = [
  "tecnico",
  "responsable",
  "administracion",
  "direccion",
];

// Puerto de horas de la Parte 12 simulado: los identificadores de `conHoras` tienen horas registradas.
export class HorasSimuladas implements HoursUsage {
  readonly conHoras = new Set<string>();

  hasHours(_kind: HoursOwnerKind, id: string): Promise<boolean> {
    return Promise.resolve(this.conHoras.has(id));
  }
}

export function mundo() {
  const auditChanges = new InMemoryAuditChanges();
  const repository = new InMemoryCatalogRepository(auditChanges);
  const horas = new HorasSimuladas();
  const catalogService = createCatalogService({ authorize, repository, now: () => AHORA });
  const budgetService = createBudgetService({
    authorize,
    repository,
    hoursUsage: horas,
    now: () => AHORA,
  });
  return { auditChanges, repository, horas, catalogService, budgetService };
}

export type Mundo = ReturnType<typeof mundo>;

export const administrador = { id: ADMIN_ID, role: "administracion" as const };

// Servidor con las cuatro herramientas; quien llama tiene el rol dado (null: token sin rol conocido). El borrado
// de presupuestos usa el almacén de permisos `permits` (por defecto, uno propio con el reloj real); una prueba
// puede pasar el suyo para controlar el reloj o compartirlo con `borrar_tarea`.
export function servidorComo(
  elMundo: Mundo,
  role: Role | null,
  opciones: {
    readonly subject?: string;
    readonly audit?: AuditLog;
    readonly internalLog?: InternalLog;
    readonly permits?: DeletePermits;
  } = {},
): { server: TaskServer; audit: AuditLog; permits: DeletePermits } {
  const permits = opciones.permits ?? createDeletePermits();
  const audit = opciones.audit ?? new InMemoryAuditLog();
  const deps: CatalogToolDeps = {
    catalogService: elMundo.catalogService,
    budgetService: elMundo.budgetService,
    currentActor: () => Promise.resolve({ id: opciones.subject ?? TECNICO_ID, role }),
    audit,
    ...(opciones.internalLog === undefined ? {} : { internalLog: opciones.internalLog }),
  };
  const server = servidorProtegido();
  registerSearchClients(server, deps);
  registerListBudgets(server, deps);
  registerManageCatalog(server, deps);
  const budgetDeps: BudgetToolDeps = { ...deps, permits };
  registerManageBudgets(server, budgetDeps);
  return { server, audit, permits };
}

// Siembra un cliente como Administración y devuelve su identificador.
export async function crearCliente(elMundo: Mundo, name: string): Promise<string> {
  const resultado = await elMundo.catalogService.createClient(administrador, { name });
  if (resultado.status !== "guardado") throw new Error("No se creó el cliente de la prueba");
  return resultado.entity.id;
}

export async function crearProyecto(
  elMundo: Mundo,
  name: string,
  clientId?: string,
): Promise<string> {
  const resultado = await elMundo.catalogService.createProject(administrador, {
    name,
    ...(clientId === undefined ? {} : { clientId }),
  });
  if (resultado.status !== "guardado") throw new Error("No se creó el proyecto de la prueba");
  return resultado.entity.id;
}

export async function crearPresupuesto(
  elMundo: Mundo,
  number: string,
  clientId: string,
  projectId?: string,
): Promise<string> {
  const presupuesto = await elMundo.budgetService.createBudget(administrador, {
    number,
    clientId,
    ...(projectId === undefined ? {} : { projectId }),
  });
  return presupuesto.id;
}

// Herramientas que ve una llamada tools/list con un token válido.
export async function herramientasListadas(server: TaskServer): Promise<
  readonly {
    readonly name: string;
    readonly _meta?: { readonly ui?: { readonly visibility?: readonly string[] } };
  }[]
> {
  const { message } = await callModern(server, "tools/list", {}, undefined, conToken());
  const resultado = (message as { result?: { tools?: unknown } }).result?.tools;
  if (!Array.isArray(resultado)) throw new Error("tools/list sin herramientas");
  return resultado as { name: string; _meta?: { ui?: { visibility?: string[] } } }[];
}

export const codigoDe = (resultado: { readonly structuredContent?: unknown }): unknown =>
  (resultado.structuredContent as { codigo?: unknown } | undefined)?.codigo;

// Foto de todo lo que guardan los catálogos y la auditoría de cambios, para probar «no cambia nada».
export async function foto(elMundo: Mundo): Promise<unknown> {
  const opciones = { includeInactive: true };
  return {
    clientes: await elMundo.repository.list("cliente", opciones),
    subclientes: await elMundo.repository.list("subcliente", opciones),
    proyectos: await elMundo.repository.list("proyecto", opciones),
    bloques: await elMundo.repository.list("bloque", opciones),
    presupuestos: await elMundo.repository.listBudgets(opciones),
    cambios: elMundo.auditChanges.events().length,
  };
}
