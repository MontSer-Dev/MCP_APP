// Herramienta parar_tarea (Parte 12, T8; S4, S6.1, S8), visible para el modelo y para la App y solo para el
// propio técnico. Escritura acotada (D7): sin confirmación. Cierra la sesión abierta de esa tarea con la hora
// del servidor; la entrada es solo la tarea. Los permisos los decide el servicio.
import type { z } from "zod";
import { audited } from "../audited-tool.ts";
import { pararTareaEntrada, pararTareaSalida, type SessionToolDeps } from "../session-contracts.ts";
import { toolError } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { SCOPE_WRITE, type TaskServer } from "../tool-scopes.ts";
import { describeSession, toPublicSession } from "./session-projection.ts";

export function registerStopTask(server: TaskServer, deps: SessionToolDeps) {
  claimToolName(server, "parar_tarea");
  const now = deps.now ?? (() => new Date());
  return server.tool(
    {
      name: "parar_tarea",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_WRITE] }],
      description: "Cierra la sesión abierta de una tarea propia con la hora del servidor.",
      inputSchema: pararTareaEntrada,
      outputSchema: pararTareaSalida,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    audited(deps, "editar", "parar_tarea", async (args: z.infer<typeof pararTareaEntrada>, ctx) => {
      try {
        const session = await deps.sessionService.stop(await deps.currentActor(ctx), {
          taskId: args.tarea_id,
        });
        const salida = pararTareaSalida.parse({ sesion: toPublicSession(session, now()) });
        return {
          content: [{ type: "text", text: describeSession(salida.sesion) }],
          structuredContent: salida,
        };
      } catch (error) {
        return toolError(error);
      }
    }),
  );
}
