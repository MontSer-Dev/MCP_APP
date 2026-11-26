// Herramienta crear_tarea (Parte 5, prueba 1), visible para el modelo y para la App (S1): es la escritura
// limitada del refuerzo V3. El servidor pone el id, el estado, las fechas y el propietario; la entrada es un
// objeto estricto que no los admite. Los errores siguen el contrato errorHerramienta (D-3).
import { SCOPE_WRITE, type TaskServer } from "../tool-scopes.ts";
import { crearTareaEntrada, crearTareaSalida } from "../contracts.ts";
import { toPublicTask } from "../task-projection.ts";
import { toolError } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { AVISO_DE_DATOS, describeTask } from "../untrusted-text.ts";
import type { TaskToolDeps } from "./deps.ts";
import type { z } from "zod";
import { audited } from "../audited-tool.ts";

export function registerCreateTask(server: TaskServer, deps: TaskToolDeps) {
  claimToolName(server, "crear_tarea");
  return server.tool(
    {
      name: "crear_tarea",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_WRITE] }],
      description:
        "Crea una tarea del usuario con título y, opcionalmente, descripción, prioridad, fecha límite y cliente, subcliente, presupuesto, proyecto y bloque.",
      inputSchema: crearTareaEntrada,
      outputSchema: crearTareaSalida,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    audited(deps, "crear", "crear_tarea", async (args: z.infer<typeof crearTareaEntrada>, ctx) => {
      try {
        const tarea = await deps.taskService.createTask(await deps.currentActor(ctx), {
          title: args.titulo,
          ...(args.descripcion === undefined ? {} : { description: args.descripcion }),
          ...(args.prioridad === undefined ? {} : { priority: args.prioridad }),
          ...(args.fecha_limite === undefined ? {} : { dueDate: args.fecha_limite }),
          ...(args.cliente_id === undefined ? {} : { clientId: args.cliente_id }),
          ...(args.subcliente_id === undefined ? {} : { subclientId: args.subcliente_id }),
          ...(args.presupuesto_id === undefined ? {} : { budgetId: args.presupuesto_id }),
          ...(args.proyecto_id === undefined ? {} : { projectId: args.proyecto_id }),
          ...(args.bloque_id === undefined ? {} : { blockId: args.bloque_id }),
        });
        const salida = crearTareaSalida.parse({ tarea: toPublicTask(tarea) });
        return {
          content: [
            {
              type: "text",
              text: `Tarea creada: ${describeTask(salida.tarea)}\n${AVISO_DE_DATOS}`,
            },
          ],
          structuredContent: salida,
        };
      } catch (error) {
        return toolError(error);
      }
    }),
  );
}
