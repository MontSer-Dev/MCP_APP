// Herramienta mi_trabajo (Parte 12; S4, S6.11, S7, D13), visible para el modelo y para la App; abre el widget
// «Mi trabajo». Sin entrada: devuelve en una sola llamada los cronómetros en marcha (máximo dos), las tareas
// abiertas del propio técnico y el total imputado hoy. La identidad y el rol salen del contexto del servidor;
// los permisos los deciden los servicios con la función de autorización. Los títulos son texto no fiable.
// La hora mostrada es orientativa (hora de Madrid): la válida es la del servidor.
import { DomainError } from "../../domain/errors.ts";
import type { Task } from "../../domain/task.ts";
import { madridDay } from "../../domain/time/madrid-time.ts";
import { type HoursToolDeps, miTrabajoEntrada, miTrabajoSalida } from "../hours-contracts.ts";
import { toolError } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { SCOPE_READ, type TaskServer } from "../tool-scopes.ts";
import { describeMyWork, toMyWorkOutput } from "./hours-projection.ts";

// Nombre de la vista en views/: el host la carga como ui://views/mi-trabajo.html.
export const MY_WORK_VIEW = "mi-trabajo";

// CSP del widget: ningún dominio externo (se declara aunque coincida con el valor por defecto, CLAUDE.md).
export const MY_WORK_VIEW_CSP = {
  connectDomains: [],
  resourceDomains: [],
  frameDomains: [],
  baseUriDomains: [],
} as const satisfies Record<string, readonly string[]>;

// Ningún permiso del sandbox: ni cámara, ni micrófono, ni ubicación, ni portapapeles.
export const MY_WORK_VIEW_PERMISSIONS = {} as const;

export function registerMyWork(server: TaskServer, deps: HoursToolDeps) {
  claimToolName(server, "mi_trabajo");
  const now = deps.now ?? (() => new Date());
  return server.tool(
    {
      name: "mi_trabajo",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_READ] }],
      description:
        "Abre «Mi trabajo»: tus cronómetros en marcha, tus tareas abiertas y el total imputado hoy. " +
        "La hora mostrada es orientativa; la válida es la del servidor.",
      inputSchema: miTrabajoEntrada,
      outputSchema: miTrabajoSalida,
      annotations: { readOnlyHint: true },
      view: {
        name: MY_WORK_VIEW,
        csp: {
          connectDomains: [...MY_WORK_VIEW_CSP.connectDomains],
          resourceDomains: [...MY_WORK_VIEW_CSP.resourceDomains],
          frameDomains: [...MY_WORK_VIEW_CSP.frameDomains],
          baseUriDomains: [...MY_WORK_VIEW_CSP.baseUriDomains],
        },
        permissions: { ...MY_WORK_VIEW_PERMISSIONS },
      },
    },
    async (_args, ctx) => {
      try {
        const actor = await deps.currentActor(ctx);
        const current = now();
        // Primero las horas: si el servicio deniega, no se lee nada más.
        const day = await deps.hoursService.myDay(actor, madridDay(current));
        const page = await deps.taskService.listTasks(actor, { status: "pendiente" });
        const runningTitles = new Map<string, string>();
        const byId = new Map<string, Task>(page.tasks.map((t) => [t.id, t]));
        for (const running of day.running) {
          const known = byId.get(running.taskId);
          if (known !== undefined) {
            runningTitles.set(running.taskId, known.title);
            continue;
          }
          // Una tarea en marcha puede estar completada o fuera del tope de la página: se pide por id (propia).
          try {
            runningTitles.set(
              running.taskId,
              (await deps.taskService.getTask(actor, running.taskId)).title,
            );
          } catch (error) {
            if (!(error instanceof DomainError && error.code === "no_encontrada")) throw error;
          }
        }
        const startedTaskIds = await deps.hoursService.startedTasks(
          actor,
          page.tasks.map((t) => t.id),
        );
        const salida = toMyWorkOutput({
          day,
          openTasks: page.tasks,
          openTotal: page.total,
          runningTitles,
          startedTaskIds,
          now: current,
        });
        return {
          content: [{ type: "text", text: describeMyWork(salida) }],
          structuredContent: salida,
        };
      } catch (error) {
        return toolError(error, deps.internalLog === undefined ? {} : { log: deps.internalLog });
      }
    },
  );
}
