// Herramienta completar_tarea (Parte 5, prueba 2), visible para el modelo y para la App (S1): cambia solo el
// estado, en los dos sentidos; es de bajo impacto y reversible (refuerzo V3) e idempotente (Parte 3, C11).
// La tarea se busca por id y propietario a la vez: una ajena responde «no encontrada» (Parte 3, C6).
import { SCOPE_WRITE, type TaskServer } from "../tool-scopes.ts";
import { completarTareaEntrada, completarTareaSalida } from "../contracts.ts";
import { toPublicTask } from "../task-projection.ts";
import { toolError } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { AVISO_DE_DATOS, describeTask } from "../untrusted-text.ts";
import type { TaskToolDeps } from "./deps.ts";
import type { z } from "zod";
import { audited } from "../audited-tool.ts";

export function registerCompleteTask(server: TaskServer, deps: TaskToolDeps) {
  claimToolName(server, "completar_tarea");
  return server.tool(
    {
      name: "completar_tarea",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_WRITE] }],
      description:
        "Marca una tarea del usuario como completada o la devuelve a pendiente. Solo se puede completar una tarea que ya se ha empezado y que no tiene el cronómetro en marcha.",
      inputSchema: completarTareaEntrada,
      outputSchema: completarTareaSalida,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    audited(
      deps,
      "completar",
      "completar_tarea",
      async (args: z.infer<typeof completarTareaEntrada>, ctx) => {
        try {
          const tarea = await deps.taskService.setStatus(
            await deps.currentActor(ctx),
            args.id,
            args.estado,
          );
          const salida = completarTareaSalida.parse({ tarea: toPublicTask(tarea) });
          const accion =
            salida.tarea.estado === "completada"
              ? "Tarea completada"
              : "Tarea marcada como pendiente";
          return {
            content: [
              { type: "text", text: `${accion}: ${describeTask(salida.tarea)}\n${AVISO_DE_DATOS}` },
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
