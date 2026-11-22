import type { TaskService } from "../../domain/task-service.ts";

// Lo que necesita cada herramienta de tareas: el servicio del dominio y la identidad del contexto del
// servidor (nunca de los argumentos). En local, LOCAL_OWNER_ID (Parte 4, D-3); en la Etapa 3, el token.
export interface TaskToolDeps {
  readonly taskService: TaskService;
  readonly currentSubject: () => string;
}
