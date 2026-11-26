// Reglas puras de los catálogos (Parte 11, S3.2, S3.3 y S3.4). Sin acceso a datos: reciben las entidades ya
// cargadas. Todas rechazan con el mismo error genérico, sin revelar qué existe.
import { DomainError } from "../errors.ts";
import { type Project, type Subclient } from "./entities.ts";

const invalid = (message: string): DomainError => new DomainError("entrada_invalida", message);

// S3.2, «la regla roja actual»: un subcliente solo se usa con su cliente. `subclient` es lo que se encontró
// por su identificador (`null` si no existe): un subcliente inexistente y uno de otro cliente se rechazan
// igual. La usará la Parte 12 al crear una tarea.
export function assertSubclientBelongsToClient(
  clientId: string,
  subclient: Subclient | null,
): void {
  if (subclient?.clientId !== clientId) {
    throw invalid("El subcliente no pertenece al cliente indicado.");
  }
}

// S3.3: si un presupuesto se vincula a un proyecto, ambos son del mismo cliente. Supuesto del orquestador: un
// proyecto SIN cliente no se puede vincular a un presupuesto (no hay cliente con el que comparar).
export function assertProjectMatchesBudgetClient(
  budgetClientId: string,
  project: Project | null,
): void {
  if (project?.clientId !== budgetClientId) {
    throw invalid("El proyecto y el presupuesto deben ser del mismo cliente.");
  }
}

// S3.4: un proyecto cerrado o desactivado no admite tareas nuevas. Cerrarlo no borra nada: conserva su
// identidad y, con ella, las horas ya registradas.
export function acceptsNewTasks(project: Pick<Project, "status" | "active">): boolean {
  return project.status === "abierto" && project.active;
}
