// Servicio de tareas del dominio (Parte 3; ampliado a cuatro roles en la Parte 10). No importa nada de
// mcp-use, de PostgreSQL, de Zod ni de src/security/ (docs/arquitectura.md, «Estructura de carpetas»).
//
// Cada operación pregunta primero a la función de autorización (Authorize, la única que decide permisos) y
// solo después toca el repositorio, siempre dentro del ámbito de «mis tareas» (V3: «aplicar la política
// antes de consultar o cambiar registros»; POL-001 y POL-005). Una tarea ajena y una que no existe
// responden igual, «no encontrada», para no revelar qué identificadores existen (prueba 6 del plan).
import { randomUUID } from "node:crypto";
import { type ChangeEvent } from "./audit-changes.ts";
import { taskChange, taskDeletion } from "./change-record.ts";
import { type AccessRequest, type Action, type Authorize, type Role } from "./authorization.ts";
import { type CatalogRepository } from "./catalog/catalog-repository.ts";
import { acceptsNewTasks, assertSubclientBelongsToClient } from "./catalog/rules.ts";
import { DomainError } from "./errors.ts";
import {
  LINK_FIELDS,
  type LinkField,
  type NewTaskInput,
  type Status,
  type Task,
  type TaskChanges,
  type TaskFilters,
  type TaskLinks,
  type TaskPage,
} from "./task.ts";
import { type SessionRepository } from "./sessions/session-repository.ts";
import { type TaskRepository } from "./task-repository.ts";
import {
  assertBudgetBelongsToClient,
  assertLinksHaveClient,
  MAX_TASKS_PER_OWNER,
  MAX_TASKS_PER_PAGE,
  validChanges,
  validNewTask,
  validStatus,
} from "./task-rules.ts";

// Quien actúa: identificador interno y rol, los dos tomados del contexto autenticado del servidor (nunca de
// argumentos). Sin rol conocido (`null`), la función de autorización deniega todo.
export interface TaskActor {
  readonly id: string;
  readonly role: Role | null;
}

export interface TaskServiceDeps {
  readonly authorize: Authorize;
  // Dice si se pueden modificar tareas de la fecha (D11, cierre de mes): es el `monthOpen` de `authorize`.
  readonly isMonthOpen: (date: Date) => Promise<boolean>;
  readonly repository: TaskRepository;
  // Parte 12 (S5): puerto del catálogo con el que se comprueban cliente, subcliente, presupuesto, proyecto y
  // bloque. Sin él, una tarea con cualquier vínculo se rechaza: nunca se acepta un vínculo sin comprobarlo.
  readonly catalog?: CatalogRepository;
  // Cierre de la Parte 13: puerto de las sesiones de trabajo, con el que se exige haber empezado la tarea (y no
  // tenerla en marcha) antes de completarla. Sin él, la regla no se aplica (pruebas del dominio); el servidor real
  // siempre lo pasa (test/server-composition.test.ts lo comprueba).
  readonly sessions?: Pick<SessionRepository, "taskIdsWithSessions" | "findOpenByTask">;
  // Reloj y generador de identificadores inyectables, para pruebas deterministas.
  readonly now?: () => Date;
  readonly newId?: () => string;
}

// Operaciones del servicio y la acción de la matriz de roles a la que corresponde (S8.3).
type Operation = "listar" | "leer" | "crear" | "editar" | "completar" | "borrar";

const ACTION_OF: Record<Operation, Action> = {
  listar: "ver",
  leer: "ver",
  crear: "crear",
  editar: "corregir",
  completar: "corregir",
  borrar: "borrar",
};

const invalid = (message: string): DomainError => new DomainError("entrada_invalida", message);

type LinkChanges = { readonly [K in LinkField]?: string | null };

// La tarea con los vínculos aplicados: null quita el vínculo (el campo deja de existir), undefined no lo toca.
function withLinks(task: Task, links: LinkChanges): Task {
  const { clientId, subclientId, budgetId, projectId, blockId, ...rest } = task;
  const current: LinkChanges = { clientId, subclientId, budgetId, projectId, blockId };
  const kept: { -readonly [K in LinkField]?: string } = {};
  for (const field of LINK_FIELDS) {
    const value = links[field] === undefined ? current[field] : links[field];
    if (value !== undefined && value !== null) kept[field] = value;
  }
  return { ...rest, ...kept };
}

const notFound = (): DomainError => new DomainError("no_encontrada", "La tarea no existe.");

export function createTaskService(deps: TaskServiceDeps) {
  const now = deps.now ?? (() => new Date());
  const newId = deps.newId ?? randomUUID;

  // Estas herramientas son «mis tareas» (S8.3): siempre `relation: "propio"`. Aunque la función devuelva un
  // ámbito más amplio (equipo, todos, resumen), se busca solo con `ownerId = actor.id`; los ámbitos amplios
  // son de las herramientas de equipo y de horas (Partes 11 y 12).
  function allowed(actor: TaskActor, operation: Operation, monthOpen?: boolean): boolean {
    const request: AccessRequest = {
      role: actor.role,
      action: ACTION_OF[operation],
      relation: "propio",
      ...(monthOpen === undefined ? {} : { monthOpen }),
    };
    return deps.authorize(request).allowed;
  }

  function deny(): never {
    throw new DomainError("no_autorizado", "No tienes permiso para esta operación.");
  }

  // Una tarea se completa solo si se ha empezado alguna vez y su cronómetro no está en marcha. Mensajes en español
  // llanos: el widget los muestra tal cual al usuario.
  async function assertCanComplete(task: Task): Promise<void> {
    if (deps.sessions === undefined) return;
    if ((await deps.sessions.findOpenByTask(task.id, task.ownerId)) !== null) {
      throw invalid("Para el cronómetro antes de completar la tarea.");
    }
    const started = await deps.sessions.taskIdsWithSessions(task.ownerId, [task.id]);
    if (!started.has(task.id)) throw invalid("Empieza la tarea antes de completarla.");
  }

  // Lecturas: la función decide antes de consultar; el ámbito es siempre el propio actor.
  function readScope(actor: TaskActor, operation: "listar" | "leer"): string {
    if (!allowed(actor, operation)) deny();
    return actor.id;
  }

  // Escrituras, primer paso: ¿puede este rol hacerlo si el mes está abierto? Es la decisión más favorable:
  // si ni así se permite, se deniega antes de consultar nada (ni tareas ni periodos).
  function gateWrite(actor: TaskActor, operation: Operation): void {
    if (!allowed(actor, operation, true)) deny();
  }

  // Escrituras, segundo paso: con el estado real del mes de la fecha del dato (D11). Con el mes cerrado se
  // deniega con el mismo error genérico `no_autorizado`.
  async function confirmWrite(actor: TaskActor, operation: Operation, date: Date): Promise<void> {
    if (!allowed(actor, operation, await deps.isMonthOpen(date))) deny();
  }

  // Busca la tarea propia para escribirla: primero el rol y, con la tarea encontrada, el mes de su
  // `createdAt` (L10). Si no está (ajena, borrada o inexistente), «no encontrada».
  async function findOwnedForWrite(actor: TaskActor, operation: Operation, id: string) {
    gateWrite(actor, operation);
    const task = await deps.repository.findActiveById(id, actor.id);
    if (task === null) throw notFound();
    await confirmWrite(actor, operation, task.createdAt);
    return task;
  }

  // Guarda el cambio y su auditoría en UNA sola operación del repositorio (S9, L18): si falla cualquiera de
  // los dos, no se aplica ninguno y el error se propaga; el servicio no guarda y audita por separado ni
  // «restaura». Si la tarea dejó de estar activa entre la búsqueda y el guardado, no se aplica ni se
  // registra nada y responde «no encontrada».
  async function saveAudited(task: Task, event: ChangeEvent): Promise<Task> {
    if (!(await deps.repository.updateAudited(task, event))) throw notFound();
    return task;
  }

  // Guarda la corrección y, si algún campo auditable cambió, deja el valor anterior y el nuevo en la misma
  // transacción. Si no cambió ninguno, se guarda con el `update` normal y no se registra nada.
  async function saveCorrection(actor: TaskActor, before: Task, after: Task): Promise<Task> {
    const change = taskChange(before, after);
    if (change === null) {
      if (!(await deps.repository.update(after))) throw notFound();
      return after;
    }
    return saveAudited(after, {
      occurredAt: after.updatedAt,
      actor: actor.id,
      action: "corregir",
      resourceType: "tarea",
      resource: after.id,
      before: change.before,
      after: change.after,
      reason: null,
      correlation: null,
    });
  }

  // Parte 12 (S5, prueba 10): comprueba contra el catálogo los vínculos que se añaden o cambian y las parejas
  // que dependen de ellos. Lo que no cambia no se revalida (un proyecto cerrado después no bloquea editar el
  // título). Inexistente, ajeno y de otro cliente responden con el mismo mensaje.
  async function assertLinksUsable(
    links: TaskLinks,
    changed: ReadonlySet<LinkField>,
  ): Promise<void> {
    if (changed.size === 0) return;
    assertLinksHaveClient(links);
    const catalog = deps.catalog;
    if (catalog === undefined) throw invalid("No se puede comprobar el catálogo.");
    const { clientId, subclientId, budgetId, projectId, blockId } = links;
    const pairChanged = changed.has("clientId");

    if (clientId !== undefined && changed.has("clientId")) {
      const client = await catalog.find("cliente", clientId);
      if (client?.active !== true) throw invalid("El cliente no es válido.");
    }
    if (clientId !== undefined && subclientId !== undefined) {
      if (pairChanged || changed.has("subclientId")) {
        const subclient = await catalog.find("subcliente", subclientId);
        assertSubclientBelongsToClient(clientId, subclient);
        if (changed.has("subclientId") && !subclient?.active) {
          throw invalid("El subcliente no es válido.");
        }
      }
    }
    if (clientId !== undefined && budgetId !== undefined) {
      if (pairChanged || changed.has("budgetId")) {
        const budget = await catalog.findBudget(budgetId);
        assertBudgetBelongsToClient(clientId, budget);
        if (changed.has("budgetId") && !budget?.active) {
          throw invalid("El presupuesto no es válido.");
        }
      }
    }
    if (projectId !== undefined && changed.has("projectId")) {
      const project = await catalog.find("proyecto", projectId);
      if (project === null || !acceptsNewTasks(project)) {
        throw invalid("El proyecto no existe o no admite tareas nuevas.");
      }
    }
    if (blockId !== undefined && changed.has("blockId")) {
      const block = await catalog.find("bloque", blockId);
      if (block?.active !== true) throw invalid("El bloque no es válido.");
    }
  }

  return {
    // El id, el estado, las fechas y el propietario los pone el sistema: la tarea se construye solo con
    // los campos permitidos de la entrada, y cualquier otro campo que llegue se ignora (S3).
    async createTask(actor: TaskActor, input: NewTaskInput): Promise<Task> {
      gateWrite(actor, "crear");
      const createdAt = now();
      await confirmWrite(actor, "crear", createdAt);
      const { links, ...fields } = validNewTask(input);
      await assertLinksUsable(links, new Set(LINK_FIELDS.filter((f) => links[f] !== undefined)));
      const task: Task = {
        ...fields,
        ...links,
        id: newId(),
        ownerId: actor.id,
        status: "pendiente",
        createdAt,
        updatedAt: createdAt,
        deletedAt: null,
      };
      // Límite de tareas por propietario (AM-08, AM-14): contar e insertar es una sola operación atómica
      // del repositorio, así que dos altas simultáneas no pueden superarlo (C12).
      if (!(await deps.repository.insertWithinLimit(task, MAX_TASKS_PER_OWNER))) {
        throw new DomainError("limite_alcanzado", "Has llegado al máximo de 500 tareas.");
      }
      return task;
    },

    // Solo las tareas del propietario, no borradas, con los filtros; como mucho 100 y el total (AM-22).
    // async: si la función deniega, el error llega como promesa rechazada, igual que en las demás.
    async listTasks(actor: TaskActor, filters: TaskFilters): Promise<TaskPage> {
      return deps.repository.findActiveByOwner(
        readScope(actor, "listar"),
        filters,
        MAX_TASKS_PER_PAGE,
      );
    },

    async getTask(actor: TaskActor, id: string): Promise<Task> {
      const task = await deps.repository.findActiveById(id, readScope(actor, "leer"));
      if (task === null) throw notFound();
      return task;
    },

    async setStatus(actor: TaskActor, id: string, status: Status): Promise<Task> {
      const task = await findOwnedForWrite(actor, "completar", id);
      const next = validStatus(status);
      if (next === "completada" && task.status !== "completada") await assertCanComplete(task);
      return saveCorrection(actor, task, {
        ...task,
        status: next,
        updatedAt: now(),
      });
    },

    async editTask(actor: TaskActor, id: string, changes: TaskChanges): Promise<Task> {
      const task = await findOwnedForWrite(actor, "editar", id);
      const { fields, links } = validChanges(changes);
      const next = withLinks({ ...task, ...fields, updatedAt: now() }, links);
      await assertLinksUsable(
        next,
        new Set(LINK_FIELDS.filter((f) => links[f] !== undefined && next[f] !== task[f])),
      );
      return saveCorrection(actor, task, next);
    },

    // Comprobación previa al borrado (Parte 5, C6): la capa MCP la usa antes de emitir el permiso de un solo
    // uso, para no emitirlo si la función no deja borrar. No cambia la tarea.
    async checkDelete(actor: TaskActor, id: string): Promise<Task> {
      return findOwnedForWrite(actor, "borrar", id);
    },

    // Borrado lógico y auditado (AM-11, D8): la tarea deja de verse pero se conserva con su fecha de
    // borrado; el borrado y su registro son una sola transacción (S9). El permiso temporal de un solo uso se exige en la capa MCP (Parte 5).
    async deleteTask(actor: TaskActor, id: string): Promise<void> {
      const task = await findOwnedForWrite(actor, "borrar", id);
      const deletedAt = now();
      const { before, after } = taskDeletion(task);
      await saveAudited(
        { ...task, deletedAt, updatedAt: deletedAt },
        {
          occurredAt: deletedAt,
          actor: actor.id,
          action: "borrar",
          resourceType: "tarea",
          resource: task.id,
          before,
          after,
          reason: null,
          correlation: null,
        },
      );
    },
  };
}

export type TaskService = ReturnType<typeof createTaskService>;
