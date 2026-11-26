import type { AuditLog } from "../../domain/audit-log.ts";
import type { BudgetService } from "../../domain/catalog/budget-service.ts";
import type { CatalogService } from "../../domain/catalog/catalog-service.ts";
import type { TaskService } from "../../domain/task-service.ts";
import type { DeletePermits } from "../../security/delete-permits.ts";
import type { InternalLog } from "../../observability/internal-log.ts";
import type { CurrentActor } from "../tool-scopes.ts";

// Lo que necesita cada herramienta de tareas: el servicio del dominio y la identidad del contexto del
// servidor (nunca de los argumentos): desde la Parte 7, el token verificado, traducido al identificador interno.
// Las de escritura, además, la auditoría (Parte 6, C9) y, si falla, el registro interno.
export interface TaskToolDeps {
  readonly taskService: TaskService;
  readonly currentActor: CurrentActor;
  readonly audit: AuditLog;
  readonly internalLog?: InternalLog;
}

// Lo que necesitan las herramientas de catálogos y presupuestos (Parte 11, T7): los dos servicios del dominio,
// que preguntan a la función de autorización; la identidad y el rol del contexto del servidor; y, para las
// escrituras, la auditoría. Ninguna herramienta decide permisos por su cuenta.
export interface CatalogToolDeps {
  readonly catalogService: CatalogService;
  readonly budgetService: BudgetService;
  readonly currentActor: CurrentActor;
  readonly audit: AuditLog;
  readonly internalLog?: InternalLog;
}

// gestionar_presupuestos, además, emite y gasta el permiso de un solo uso del borrado (el mismo almacén que
// borrar_tarea; el tipo de recurso forma parte de aquello a lo que queda ligado el permiso).
export interface BudgetToolDeps extends CatalogToolDeps {
  readonly permits: DeletePermits;
}
