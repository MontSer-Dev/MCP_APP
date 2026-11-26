// Traducción de las entidades del dominio de catálogos al contrato público de las herramientas (Parte 11, T7).
// Solo salen los campos del contrato: nunca las formas normalizadas ni las fechas internas, y nunca
// identificadores de técnicos (los catálogos no los tienen).
import type { z } from "zod";
import type { BudgetSummary } from "../../domain/catalog/budget-service.ts";
import type { Block, Budget, Client, Project, Subclient } from "../../domain/catalog/entities.ts";
import type {
  clienteBusqueda,
  entidadDeCatalogoPublica,
  presupuestoPublico,
} from "../contracts.ts";

export type ClienteBusqueda = z.infer<typeof clienteBusqueda>;
export type EntidadPublica = z.infer<typeof entidadDeCatalogoPublica>;
export type PresupuestoPublico = z.infer<typeof presupuestoPublico>;

export const toClientSearch = (client: Client): ClienteBusqueda => ({
  id: client.id,
  nombre: client.name,
  activo: client.active,
});

export const toPublicClient = (client: Client): EntidadPublica => ({
  tipo: "cliente",
  ...toClientSearch(client),
});

export const toPublicSubclient = (subclient: Subclient): EntidadPublica => ({
  tipo: "subcliente",
  id: subclient.id,
  cliente_id: subclient.clientId,
  nombre: subclient.name,
  activo: subclient.active,
});

export const toPublicProject = (project: Project): EntidadPublica => ({
  tipo: "proyecto",
  id: project.id,
  nombre: project.name,
  cliente_id: project.clientId,
  estado: project.status,
  activo: project.active,
});

export const toPublicBlock = (block: Block): EntidadPublica => ({
  tipo: "bloque",
  id: block.id,
  departamento: block.department,
  nombre: block.name,
  activo: block.active,
});

export const toPublicBudget = (budget: Budget | BudgetSummary): PresupuestoPublico => ({
  id: budget.id,
  numero: budget.number,
  cliente_id: budget.clientId,
  proyecto_id: budget.projectId,
  estado: budget.status,
  activo: budget.active,
});
