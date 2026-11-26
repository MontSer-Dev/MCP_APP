// Herramienta editar_tarea (Parte 5, C4), solo para la App (S1): el modelo no la ve en su lista porque el
// host respeta visibility ["app"] (H2). Ocultarla es obligación del host; aun así, la autorización de
// servidor se aplica igual que en cualquier otra escritura (CLAUDE.md: la visibilidad no sustituye a la
// autorización). Cambia título, descripción, prioridad o fecha límite; el estado, con completar_tarea.
import { SCOPE_WRITE, type TaskServer } from "../tool-scopes.ts";
import { editarTareaEntrada, editarTareaSalida } from "../contracts.ts";
import { toPublicTask } from "../task-projection.ts";
import { toolError } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { AVISO_DE_DATOS, describeTask } from "../untrusted-text.ts";
import type { TaskToolDeps } from "./deps.ts";
import type { z } from "zod";
import { audited } from "../audited-tool.ts";

export function registerEditTask(server: TaskServer, deps: TaskToolDeps) {
  claimToolName(server, "editar_tarea");
  return server.tool(
    {
      name: "editar_tarea",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_WRITE] }],
      description:
        "Cambia el título, la descripción, la prioridad, la fecha límite o el cliente, subcliente, presupuesto, proyecto y bloque de una tarea del usuario.",
      inputSchema: editarTareaEntrada,
      outputSchema: editarTareaSalida,
      visibility: "app",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    audited(
      deps,
      "editar",
      "editar_tarea",
      async (args: z.infer<typeof editarTareaEntrada>, ctx) => {
        try {
          const tarea = await deps.taskService.editTask(await deps.currentActor(ctx), args.id, {
            ...(args.titulo === undefined ? {} : { title: args.titulo }),
            ...(args.descripcion === undefined ? {} : { description: args.descripcion }),
            ...(args.prioridad === undefined ? {} : { priority: args.prioridad }),
            ...(args.fecha_limite === undefined ? {} : { dueDate: args.fecha_limite }),
            ...(args.cliente_id === undefined ? {} : { clientId: args.cliente_id }),
            ...(args.subcliente_id === undefined ? {} : { subclientId: args.subcliente_id }),
            ...(args.presupuesto_id === undefined ? {} : { budgetId: args.presupuesto_id }),
            ...(args.proyecto_id === undefined ? {} : { projectId: args.proyecto_id }),
            ...(args.bloque_id === undefined ? {} : { blockId: args.bloque_id }),
          });
          const salida = editarTareaSalida.parse({ tarea: toPublicTask(tarea) });
          return {
            content: [
              {
                type: "text",
                text: `Tarea editada: ${describeTask(salida.tarea)}\n${AVISO_DE_DATOS}`,
              },
            ],
            structuredContent: salida,
          };
        } catch (error) {
          return toolError(error);
        }
      },
    ),
  );
}
