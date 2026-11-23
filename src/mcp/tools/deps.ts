import type { AuditLog } from "../../domain/audit-log.ts";
import type { TaskService } from "../../domain/task-service.ts";
import type { InternalLog } from "../../observability/internal-log.ts";
import type { CurrentSubject } from "../tool-scopes.ts";

// Lo que necesita cada herramienta de tareas: el servicio del dominio y la identidad del contexto del
// servidor (nunca de los argumentos): desde la Parte 7, el token verificado, traducido al identificador interno.
// Las de escritura, además, la auditoría (Parte 6, C9) y, si falla, el registro interno.
export interface TaskToolDeps {
  readonly taskService: TaskService;
  readonly currentSubject: CurrentSubject;
  readonly audit: AuditLog;
  readonly internalLog?: InternalLog;
}
