// Piezas comunes de los servicios de catálogos y de presupuestos (Parte 11, T3): errores genéricos, la
// pregunta a la función de autorización, los valores que se auditan y la construcción del evento de auditoría.
// La autorización la decide SOLO `Authorize`; aquí no hay ninguna comprobación de permisos propia.
import {
  type ChangeAction,
  type ChangeEvent,
  type ChangeResourceType,
  type ChangeValues,
} from "../audit-changes.ts";
import { type Action, type Authorize, type Role } from "../authorization.ts";
import { DomainError } from "../errors.ts";
import { type CatalogRepository } from "./catalog-repository.ts";
import { type Budget, type CatalogEntityMap, type CatalogKind, type Client } from "./entities.ts";

// Quien actúa: identificador interno y rol, los dos tomados del contexto autenticado del servidor (nunca de
// argumentos). Sin rol conocido (`null`), la función de autorización deniega todo.
export interface CatalogActor {
  readonly id: string;
  readonly role: Role | null;
}

export const invalid = (message: string): DomainError =>
  new DomainError("entrada_invalida", message);
export const notFound = (message: string): DomainError => new DomainError("no_encontrada", message);

// Mensaje único para toda denegación: no revela si el recurso existe ni qué regla ha decidido.
export function assertAllowed(authorize: Authorize, actor: CatalogActor, action: Action): void {
  if (!authorize({ role: actor.role, action, relation: "propio" }).allowed) {
    throw new DomainError("no_autorizado", "No tienes permiso para esta operación.");
  }
}

export async function requireActiveClient(
  repository: CatalogRepository,
  clientId: string,
): Promise<Client> {
  const client = await repository.find("cliente", clientId);
  if (client === null) throw notFound("El cliente no existe.");
  if (!client.active) throw invalid("El cliente está desactivado.");
  return client;
}

// ---- Valores que se auditan: solo campos de negocio, nunca la forma normalizada ni las fechas. ----

const VALUES: { readonly [K in CatalogKind]: (entity: CatalogEntityMap[K]) => ChangeValues } = {
  cliente: (e) => ({ name: e.name, active: e.active }),
  subcliente: (e) => ({ name: e.name, clientId: e.clientId, active: e.active }),
  proyecto: (e) => ({ name: e.name, clientId: e.clientId, status: e.status, active: e.active }),
  bloque: (e) => ({ department: e.department, name: e.name, active: e.active }),
};

export function catalogValues<K extends CatalogKind>(
  kind: K,
  entity: CatalogEntityMap[K],
): ChangeValues {
  const values: (entity: CatalogEntityMap[K]) => ChangeValues = VALUES[kind];
  return values(entity);
}

export const budgetValues = (b: Budget): ChangeValues => ({
  number: b.number,
  clientId: b.clientId,
  projectId: b.projectId,
  status: b.status,
  active: b.active,
});

// Solo los campos que cambian. `null` si no cambió ninguno (entonces no se guarda ni se audita).
export function changedValues(
  before: ChangeValues,
  after: ChangeValues,
): { readonly before: ChangeValues; readonly after: ChangeValues } | null {
  const previous: Record<string, string | number | boolean | null> = {};
  const next: Record<string, string | number | boolean | null> = {};
  for (const [field, value] of Object.entries(after)) {
    if (before[field] === value) continue;
    previous[field] = before[field] ?? null;
    next[field] = value;
  }
  return Object.keys(next).length === 0 ? null : { before: previous, after: next };
}

export function auditEvent(
  actor: CatalogActor,
  at: Date,
  action: ChangeAction,
  resourceType: ChangeResourceType,
  resource: string,
  before: ChangeValues | null,
  after: ChangeValues | null,
): ChangeEvent {
  return {
    occurredAt: at,
    actor: actor.id,
    action,
    resourceType,
    resource,
    before,
    after,
    reason: null,
    correlation: null,
  };
}
