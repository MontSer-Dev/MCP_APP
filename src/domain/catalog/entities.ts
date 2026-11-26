// Entidades de los catálogos (Parte 11, S5): cliente (nombre único), subcliente (de un cliente), proyecto
// (abierto o cerrado, cliente opcional), bloque (departamento + nombre) y presupuesto (número único, cliente
// obligatorio, proyecto opcional). Dominio puro: no importa mcp-use, pg, zod ni otras capas.
//
// Todas llevan `active` (desactivar en lugar de borrar, D12) y la forma normalizada (`normalizedName`,
// `normalizedNumber`) la calcula SIEMPRE este módulo con `normalizeName`; el llamante nunca la fija.
// El nombre que se guarda y se enseña es el original, sin espacios en los extremos.
import { DomainError } from "../errors.ts";
import { normalizeName, stripInvisible } from "../normalize.ts";

export const MAX_NAME_LENGTH = 120;
export const MAX_NUMBER_LENGTH = 40;
export const MAX_DEPARTMENT_LENGTH = 80;

export type OpenState = "abierto" | "cerrado";

export type CatalogKind = "cliente" | "subcliente" | "proyecto" | "bloque";

interface Stamped {
  readonly id: string;
  readonly active: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface Client extends Stamped {
  readonly name: string;
  readonly normalizedName: string;
}

export interface Subclient extends Stamped {
  readonly clientId: string;
  readonly name: string;
  readonly normalizedName: string;
}

export interface Project extends Stamped {
  readonly name: string;
  readonly normalizedName: string;
  // Supuesto del orquestador (S5): el cliente del proyecto es opcional.
  readonly clientId: string | null;
  readonly status: OpenState;
}

export interface Block extends Stamped {
  readonly department: string;
  readonly normalizedDepartment: string;
  readonly name: string;
  readonly normalizedName: string;
}

export interface Budget extends Stamped {
  readonly number: string;
  readonly normalizedNumber: string;
  readonly clientId: string;
  readonly projectId: string | null;
  // Supuesto del orquestador (L3): el «estado» del presupuesto es abierto o cerrado, como el del proyecto.
  readonly status: OpenState;
}

export interface CatalogEntityMap {
  readonly cliente: Client;
  readonly subcliente: Subclient;
  readonly proyecto: Project;
  readonly bloque: Block;
}

const invalid = (message: string): DomainError => new DomainError("entrada_invalida", message);

// Texto válido: cadena, con contenido visible tras normalizar (un valor de solo caracteres de ancho cero no
// vale) y no más largo que el límite.
function validText(value: unknown, max: number, label: string): string {
  if (typeof value !== "string") throw invalid(`${label} no es válido.`);
  // Sin caracteres invisibles: un nombre con uno se ve igual que otro sin él (V3).
  const text = stripInvisible(value).trim();
  if (normalizeName(text) === "") throw invalid(`${label} no puede estar vacío.`);
  if (text.length > max) throw invalid(`${label} no puede superar ${String(max)} caracteres.`);
  return text;
}

const validName = (value: unknown): string => validText(value, MAX_NAME_LENGTH, "El nombre");
const validNumber = (value: unknown): string => validText(value, MAX_NUMBER_LENGTH, "El número");
const validDepartment = (value: unknown): string =>
  validText(value, MAX_DEPARTMENT_LENGTH, "El departamento");

function validId(value: unknown, label: string): string {
  if (typeof value !== "string" || value === "") throw invalid(`${label} no es válido.`);
  return value;
}

function validState(value: unknown): OpenState {
  if (value === "abierto" || value === "cerrado") return value;
  throw invalid("El estado debe ser abierto o cerrado.");
}

export function newClient(id: string, name: string, now: Date): Client {
  const clean = validName(name);
  return {
    id,
    name: clean,
    normalizedName: normalizeName(clean),
    active: true,
    createdAt: now,
    updatedAt: now,
  };
}

export function newSubclient(id: string, clientId: string, name: string, now: Date): Subclient {
  const clean = validName(name);
  return {
    id,
    clientId: validId(clientId, "El cliente"),
    name: clean,
    normalizedName: normalizeName(clean),
    active: true,
    createdAt: now,
    updatedAt: now,
  };
}

export function newProject(id: string, name: string, clientId: string | null, now: Date): Project {
  const clean = validName(name);
  return {
    id,
    name: clean,
    normalizedName: normalizeName(clean),
    clientId: clientId === null ? null : validId(clientId, "El cliente"),
    status: "abierto",
    active: true,
    createdAt: now,
    updatedAt: now,
  };
}

export function newBlock(id: string, department: string, name: string, now: Date): Block {
  const cleanDepartment = validDepartment(department);
  const clean = validName(name);
  return {
    id,
    department: cleanDepartment,
    normalizedDepartment: normalizeName(cleanDepartment),
    name: clean,
    normalizedName: normalizeName(clean),
    active: true,
    createdAt: now,
    updatedAt: now,
  };
}

export function newBudget(
  id: string,
  number: string,
  clientId: string,
  projectId: string | null,
  now: Date,
): Budget {
  const clean = validNumber(number);
  return {
    id,
    number: clean,
    normalizedNumber: normalizeName(clean),
    clientId: validId(clientId, "El cliente"),
    projectId: projectId === null ? null : validId(projectId, "El proyecto"),
    status: "abierto",
    active: true,
    createdAt: now,
    updatedAt: now,
  };
}

// ---- Ediciones: devuelven una copia nueva con lo validado y la forma normalizada recalculada. Un campo
// ausente (`undefined`) no se toca; `null` solo es válido donde el campo es opcional. ----

export interface NameChanges {
  readonly name?: string;
}
export interface ProjectChanges extends NameChanges {
  readonly clientId?: string | null;
  readonly status?: OpenState;
}
export interface BlockChanges extends NameChanges {
  readonly department?: string;
}
export interface BudgetChanges {
  readonly number?: string;
  readonly clientId?: string;
  readonly projectId?: string | null;
  readonly status?: OpenState;
}

export function editedClient(client: Client, changes: NameChanges, now: Date): Client {
  const name = changes.name === undefined ? client.name : validName(changes.name);
  return { ...client, name, normalizedName: normalizeName(name), updatedAt: now };
}

export function editedSubclient(subclient: Subclient, changes: NameChanges, now: Date): Subclient {
  const name = changes.name === undefined ? subclient.name : validName(changes.name);
  return { ...subclient, name, normalizedName: normalizeName(name), updatedAt: now };
}

export function editedProject(project: Project, changes: ProjectChanges, now: Date): Project {
  const name = changes.name === undefined ? project.name : validName(changes.name);
  let clientId = project.clientId;
  if (changes.clientId !== undefined) {
    clientId = changes.clientId === null ? null : validId(changes.clientId, "El cliente");
  }
  return {
    ...project,
    name,
    normalizedName: normalizeName(name),
    clientId,
    status: changes.status === undefined ? project.status : validState(changes.status),
    updatedAt: now,
  };
}

export function editedBlock(block: Block, changes: BlockChanges, now: Date): Block {
  const department =
    changes.department === undefined ? block.department : validDepartment(changes.department);
  const name = changes.name === undefined ? block.name : validName(changes.name);
  return {
    ...block,
    department,
    normalizedDepartment: normalizeName(department),
    name,
    normalizedName: normalizeName(name),
    updatedAt: now,
  };
}

export function editedBudget(budget: Budget, changes: BudgetChanges, now: Date): Budget {
  const number = changes.number === undefined ? budget.number : validNumber(changes.number);
  let projectId = budget.projectId;
  if (changes.projectId !== undefined) {
    projectId = changes.projectId === null ? null : validId(changes.projectId, "El proyecto");
  }
  return {
    ...budget,
    number,
    normalizedNumber: normalizeName(number),
    clientId:
      changes.clientId === undefined ? budget.clientId : validId(changes.clientId, "El cliente"),
    projectId,
    status: changes.status === undefined ? budget.status : validState(changes.status),
    updatedAt: now,
  };
}
