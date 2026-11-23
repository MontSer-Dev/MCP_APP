import type { AuditLog } from "../../domain/audit-log.ts";
import type { TaskService } from "../../domain/task-service.ts";
import type { InternalLog } from "../../observability/internal-log.ts";

// Lo que necesita cada herramienta de tareas: el servicio del dominio y la identidad del contexto del
// servidor (nunca de los argumentos). En local, LOCAL_OWNER_ID (Parte 4, D-3); en la Etapa 3, el token.
// Las de escritura, además, la auditoría (Parte 6, C9) y, si falla, el registro interno.
export interface TaskToolDeps {
  readonly taskService: TaskService;
  readonly currentSubject: () => string;
  readonly audit: AuditLog;
  readonly internalLog?: InternalLog;
}
