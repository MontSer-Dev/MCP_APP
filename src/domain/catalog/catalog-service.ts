// Servicio de catálogos de clientes, subclientes, proyectos y bloques (Parte 11, T3). Dominio puro: no importa
// mcp-use, pg, zod ni src/security/. La función de autorización se inyecta (`Authorize`).
//
// API PÚBLICA (la usan las herramientas MCP `buscar_clientes` y `gestionar_catalogo`, y la Parte 12):
//   createCatalogService({ authorize, repository, now?, newId? }) -> CatalogService
//   Todas las operaciones reciben primero `actor: CatalogActor` ({ id, role }, del contexto autenticado).
//   searchClients(actor, { query, includeInactive? })           -> ClientSearch
//       { status: "ninguna" } | { status: "una", client } | { status: "varias", clients, truncated }
//   createClient(actor, { name, confirmDuplicate? })            -> SaveOutcome<Client>
//   createSubclient(actor, { clientId, name, confirmDuplicate? }) -> SaveOutcome<Subclient>
//   createProject(actor, { name, clientId?, confirmDuplicate? }) -> SaveOutcome<Project>
//   createBlock(actor, { department, name, confirmDuplicate? })  -> SaveOutcome<Block>
//   editClient / editSubclient (actor, id, { name?, confirmDuplicate? })               -> SaveOutcome<…>
//   editProject(actor, id, { name?, clientId?, status?, confirmDuplicate? })           -> SaveOutcome<Project>
//   editBlock(actor, id, { department?, name?, confirmDuplicate? })                    -> SaveOutcome<Block>
//       SaveOutcome<T> = { status: "guardado", entity } | { status: "posible_duplicado", similar }
//   deactivate / reactivate (actor, kind, id)                   -> la entidad (desactivar no borra nada)
//   getEntity(actor, kind, id)                                  -> la entidad, activa o no (informes antiguos)
//   listSubclients(actor, clientId, { includeInactive? }) / listProjects(actor, { includeInactive?, clientId? })
//   / listBlocks(actor, { includeInactive? })
//   assertSubclientOfClient(actor, clientId, subclientId)       -> void; entrada_invalida si no es suyo
//   assertProjectAcceptsNewTasks(actor, projectId)              -> void; entrada_invalida si cerrado/inactivo
// Errores: DomainError con `entrada_invalida`, `no_encontrada` y `no_autorizado`.
//
// DUPLICADOS (S3.10, D12), decisión: un nombre EXACTO ya existente en su ámbito se rechaza
// (`entrada_invalida`); un nombre distinto pero con la misma forma normalizada (sin mayúsculas, acentos ni
// caracteres invisibles) NO se crea: se devuelve `posible_duplicado` con los parecidos, activos o no. Solo se
// crea o renombra si el llamante repite con `confirmDuplicate: true`; esa confirmación es de la interfaz de
// confianza (el widget), nunca del modelo: la capa MCP debe impedir que el modelo la envíe.
//
// No hay borrado de catálogos (D12): solo desactivar y reactivar. Desactivar un cliente no desactiva en
// cascada sus subclientes, proyectos ni presupuestos. Un aviso de duplicado y su confirmación posterior no
// son atómicos: lo que sí es atómico es la unicidad exacta, que garantiza el repositorio al guardar.
import { randomUUID } from "node:crypto";
import { type Authorize } from "../authorization.ts";
import { normalizeName } from "../normalize.ts";
import { type CatalogRepository } from "./catalog-repository.ts";
import {
  type Block,
  type BlockChanges,
  type CatalogEntityMap,
  type CatalogKind,
  type Client,
  type NameChanges,
  type Project,
  type ProjectChanges,
  type Subclient,
  MAX_NAME_LENGTH,
  editedBlock,
  editedClient,
  editedProject,
  editedSubclient,
  newBlock,
  newClient,
  newProject,
  newSubclient,
} from "./entities.ts";
import { exactKey } from "./keys.ts";
import { acceptsNewTasks, assertSubclientBelongsToClient } from "./rules.ts";
import {
  type CatalogActor,
  assertAllowed,
  auditEvent,
  catalogValues,
  changedValues,
  invalid,
  notFound,
  requireActiveClient,
} from "./support.ts";

export type { CatalogActor };

export const MAX_SEARCH_RESULTS = 50;

export interface CatalogServiceDeps {
  readonly authorize: Authorize;
  readonly repository: CatalogRepository;
  // Reloj y generador de identificadores inyectables, para pruebas deterministas.
  readonly now?: () => Date;
  readonly newId?: () => string;
}

export interface ConfirmDuplicate {
  // Solo el valor booleano `true` confirma; cualquier otro valor se trata como «no confirmado».
  readonly confirmDuplicate?: boolean;
}

export type SaveOutcome<T> =
  | { readonly status: "guardado"; readonly entity: T }
  | { readonly status: "posible_duplicado"; readonly similar: readonly T[] };

export type ClientSearch =
  | { readonly status: "ninguna" }
  | { readonly status: "una"; readonly client: Client }
  | { readonly status: "varias"; readonly clients: readonly Client[]; readonly truncated: boolean };

export interface ListFlags {
  readonly includeInactive?: boolean;
}

export function createCatalogService(deps: CatalogServiceDeps) {
  const { authorize, repository } = deps;
  const now = deps.now ?? (() => new Date());
  const newId = deps.newId ?? randomUUID;

  const allow = (actor: CatalogActor): void => {
    assertAllowed(authorize, actor, "catalogo");
  };

  // Alta: nombre exacto repetido se rechaza; parecido, se avisa salvo confirmación (ver cabecera).
  async function saveNew<K extends CatalogKind>(
    actor: CatalogActor,
    kind: K,
    entity: CatalogEntityMap[K],
    confirmDuplicate: boolean | undefined,
  ): Promise<SaveOutcome<CatalogEntityMap[K]>> {
    const warning = await duplicateWarning(kind, entity, confirmDuplicate);
    if (warning !== null) return warning;
    const event = auditEvent(
      actor,
      entity.createdAt,
      "crear",
      kind,
      entity.id,
      null,
      catalogValues(kind, entity),
    );
    if ((await repository.insertAudited(kind, entity, event)) === "duplicado") {
      throw invalid("Ya existe un elemento con ese nombre.");
    }
    return { status: "guardado", entity };
  }

  async function duplicateWarning<K extends CatalogKind>(
    kind: K,
    entity: CatalogEntityMap[K],
    confirmDuplicate: boolean | undefined,
  ): Promise<{
    readonly status: "posible_duplicado";
    readonly similar: CatalogEntityMap[K][];
  } | null> {
    const similar = await repository.findSimilar(kind, entity);
    const key = exactKey(kind, entity);
    if (similar.some((other) => exactKey(kind, other) === key)) {
      throw invalid("Ya existe un elemento con ese nombre.");
    }
    if (similar.length > 0 && confirmDuplicate !== true) {
      return { status: "posible_duplicado", similar };
    }
    return null;
  }

  async function saveEdit<K extends CatalogKind>(
    actor: CatalogActor,
    kind: K,
    id: string,
    confirmDuplicate: boolean | undefined,
    build: (current: CatalogEntityMap[K], at: Date) => CatalogEntityMap[K],
    prepare?: (current: CatalogEntityMap[K], next: CatalogEntityMap[K]) => Promise<void>,
  ): Promise<SaveOutcome<CatalogEntityMap[K]>> {
    allow(actor);
    const current = await repository.find(kind, id);
    if (current === null) throw notFound("El elemento no existe.");
    const next = build(current, now());
    const change = changedValues(catalogValues(kind, current), catalogValues(kind, next));
    // Sin cambios reales no se guarda ni se audita.
    if (change === null) return { status: "guardado", entity: current };
    await prepare?.(current, next);
    if (exactKey(kind, next) !== exactKey(kind, current)) {
      const warning = await duplicateWarning(kind, next, confirmDuplicate);
      if (warning !== null) return warning;
    }
    const event = auditEvent(
      actor,
      next.updatedAt,
      "editar",
      kind,
      id,
      change.before,
      change.after,
    );
    const result = await repository.updateAudited(kind, next, event);
    if (result === "no_encontrado") throw notFound("El elemento no existe.");
    if (result === "duplicado") throw invalid("Ya existe un elemento con ese nombre.");
    return { status: "guardado", entity: next };
  }

  async function setActive<K extends CatalogKind>(
    actor: CatalogActor,
    kind: K,
    id: string,
    active: boolean,
  ): Promise<CatalogEntityMap[K]> {
    allow(actor);
    const current = await repository.find(kind, id);
    if (current === null) throw notFound("El elemento no existe.");
    if (current.active === active) return current;
    const next: CatalogEntityMap[K] = { ...current, active, updatedAt: now() };
    const event = auditEvent(
      actor,
      next.updatedAt,
      active ? "reactivar" : "desactivar",
      kind,
      id,
      { active: current.active },
      { active },
    );
    const result = await repository.updateAudited(kind, next, event);
    if (result === "no_encontrado") throw notFound("El elemento no existe.");
    if (result === "duplicado") throw invalid("Ya existe un elemento con ese nombre.");
    return next;
  }

  return {
    // S3.1: búsqueda normalizada por parte del nombre. Ninguna, una o varias coincidencias, distinguibles.
    // Por defecto solo clientes activos (D12); los informes antiguos pueden pedir también los inactivos.
    async searchClients(
      actor: CatalogActor,
      input: { readonly query: string } & ListFlags,
    ): Promise<ClientSearch> {
      allow(actor);
      if (typeof input.query !== "string") throw invalid("La búsqueda no es válida.");
      const fragment = normalizeName(input.query);
      if (fragment === "" || input.query.trim().length > MAX_NAME_LENGTH) {
        throw invalid("La búsqueda no es válida.");
      }
      const found = await repository.searchClients(fragment, {
        includeInactive: input.includeInactive === true,
        limit: MAX_SEARCH_RESULTS + 1,
      });
      const [first] = found;
      if (first === undefined) return { status: "ninguna" };
      if (found.length === 1) return { status: "una", client: first };
      return {
        status: "varias",
        clients: found.slice(0, MAX_SEARCH_RESULTS),
        truncated: found.length > MAX_SEARCH_RESULTS,
      };
    },

    async createClient(
      actor: CatalogActor,
      input: { readonly name: string } & ConfirmDuplicate,
    ): Promise<SaveOutcome<Client>> {
      allow(actor);
      return saveNew(
        actor,
        "cliente",
        newClient(newId(), input.name, now()),
        input.confirmDuplicate,
      );
    },

    async createSubclient(
      actor: CatalogActor,
      input: { readonly clientId: string; readonly name: string } & ConfirmDuplicate,
    ): Promise<SaveOutcome<Subclient>> {
      allow(actor);
      const subclient = newSubclient(newId(), input.clientId, input.name, now());
      await requireActiveClient(repository, subclient.clientId);
      return saveNew(actor, "subcliente", subclient, input.confirmDuplicate);
    },

    async createProject(
      actor: CatalogActor,
      input: { readonly name: string; readonly clientId?: string } & ConfirmDuplicate,
    ): Promise<SaveOutcome<Project>> {
      allow(actor);
      const project = newProject(newId(), input.name, input.clientId ?? null, now());
      if (project.clientId !== null) await requireActiveClient(repository, project.clientId);
      return saveNew(actor, "proyecto", project, input.confirmDuplicate);
    },

    async createBlock(
      actor: CatalogActor,
      input: { readonly department: string; readonly name: string } & ConfirmDuplicate,
    ): Promise<SaveOutcome<Block>> {
      allow(actor);
      const block = newBlock(newId(), input.department, input.name, now());
      return saveNew(actor, "bloque", block, input.confirmDuplicate);
    },

    editClient(
      actor: CatalogActor,
      id: string,
      changes: NameChanges & ConfirmDuplicate,
    ): Promise<SaveOutcome<Client>> {
      return saveEdit(actor, "cliente", id, changes.confirmDuplicate, (current, at) =>
        editedClient(current, changes, at),
      );
    },

    // El cliente de un subcliente no se cambia: pertenece a él (S3.2).
    editSubclient(
      actor: CatalogActor,
      id: string,
      changes: NameChanges & ConfirmDuplicate,
    ): Promise<SaveOutcome<Subclient>> {
      return saveEdit(actor, "subcliente", id, changes.confirmDuplicate, (current, at) =>
        editedSubclient(current, changes, at),
      );
    },

    // Cerrar o reabrir es un cambio de `status`. Mover el proyecto a otro cliente (o quitarle el cliente) se
    // rechaza si tiene presupuestos de otro cliente, para mantener la regla de S3.3.
    editProject(
      actor: CatalogActor,
      id: string,
      changes: ProjectChanges & ConfirmDuplicate,
    ): Promise<SaveOutcome<Project>> {
      return saveEdit(
        actor,
        "proyecto",
        id,
        changes.confirmDuplicate,
        (current, at) => editedProject(current, changes, at),
        async (current, next) => {
          if (next.clientId === current.clientId) return;
          if (next.clientId !== null) await requireActiveClient(repository, next.clientId);
          const budgets = await repository.listBudgets({
            includeInactive: true,
            projectId: current.id,
          });
          if (budgets.some((budget) => budget.clientId !== next.clientId)) {
            throw invalid("El proyecto tiene presupuestos de otro cliente.");
          }
        },
      );
    },

    editBlock(
      actor: CatalogActor,
      id: string,
      changes: BlockChanges & ConfirmDuplicate,
    ): Promise<SaveOutcome<Block>> {
      return saveEdit(actor, "bloque", id, changes.confirmDuplicate, (current, at) =>
        editedBlock(current, changes, at),
      );
    },

    // D12: no hay borrado; desactivar deja de ofrecerlo para usos nuevos y conserva todo lo registrado.
    deactivate<K extends CatalogKind>(
      actor: CatalogActor,
      kind: K,
      id: string,
    ): Promise<CatalogEntityMap[K]> {
      return setActive(actor, kind, id, false);
    },

    reactivate<K extends CatalogKind>(
      actor: CatalogActor,
      kind: K,
      id: string,
    ): Promise<CatalogEntityMap[K]> {
      return setActive(actor, kind, id, true);
    },

    // Lectura por identificador, activa o no: los informes antiguos siguen mostrando lo desactivado.
    async getEntity<K extends CatalogKind>(
      actor: CatalogActor,
      kind: K,
      id: string,
    ): Promise<CatalogEntityMap[K]> {
      allow(actor);
      const entity = await repository.find(kind, id);
      if (entity === null) throw notFound("El elemento no existe.");
      return entity;
    },

    async listSubclients(
      actor: CatalogActor,
      clientId: string,
      flags: ListFlags,
    ): Promise<Subclient[]> {
      allow(actor);
      return repository.list("subcliente", {
        includeInactive: flags.includeInactive === true,
        clientId,
      });
    },

    async listProjects(
      actor: CatalogActor,
      flags: ListFlags & { readonly clientId?: string },
    ): Promise<Project[]> {
      allow(actor);
      return repository.list("proyecto", {
        includeInactive: flags.includeInactive === true,
        ...(flags.clientId === undefined ? {} : { clientId: flags.clientId }),
      });
    },

    async listBlocks(actor: CatalogActor, flags: ListFlags): Promise<Block[]> {
      allow(actor);
      return repository.list("bloque", { includeInactive: flags.includeInactive === true });
    },

    // S3.2: la usará la Parte 12 al crear una tarea con cliente y subcliente.
    async assertSubclientOfClient(
      actor: CatalogActor,
      clientId: string,
      subclientId: string,
    ): Promise<void> {
      allow(actor);
      assertSubclientBelongsToClient(clientId, await repository.find("subcliente", subclientId));
    },

    // S3.4 (solo como regla de dominio, S8d): un proyecto cerrado o desactivado no admite tareas nuevas.
    async assertProjectAcceptsNewTasks(actor: CatalogActor, projectId: string): Promise<void> {
      allow(actor);
      const project = await repository.find("proyecto", projectId);
      if (project === null || !acceptsNewTasks(project)) {
        throw invalid("El proyecto no admite tareas nuevas.");
      }
    },
  };
}

export type CatalogService = ReturnType<typeof createCatalogService>;
