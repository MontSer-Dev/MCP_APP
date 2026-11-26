// Herramienta iniciar_tarea (Parte 12, T8; S4, S6.1, S6.2, S8), visible para el modelo y para la App y solo para
// el propio técnico. Escritura acotada (D7): sin confirmación. La entrada es solo la tarea: la hora, el
// propietario y el identificador los pone el servidor. Iniciar una tarea ya en marcha devuelve su sesión
// (idempotente); una tercera simultánea se rechaza con un mensaje claro. Los permisos los decide el servicio.
import type { z } from "zod";
import { audited } from "../audited-tool.ts";
import {
  iniciarTareaEntrada,
  iniciarTareaSalida,
  type SessionToolDeps,
} from "../session-contracts.ts";
import { toolError } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { SCOPE_WRITE, type TaskServer } from "../tool-scopes.ts";
import { describeSession, toPublicSession } from "./session-projection.ts";

export function registerStartTask(server: TaskServer, deps: SessionToolDeps) {
  claimToolName(server, "iniciar_tarea");
  const now = deps.now ?? (() => new Date());
  return server.tool(
    {
      name: "iniciar_tarea",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_WRITE] }],
      description:
        "Abre una sesión propia en una tarea con la hora del servidor. Si la tarea ya está en marcha, " +
        "devuelve la sesión abierta; rechaza una tercera tarea simultánea.",
      inputSchema: iniciarTareaEntrada,
      outputSchema: iniciarTareaSalida,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    audited(
      deps,
      "crear",
      "iniciar_tarea",
      async (args: z.infer<typeof iniciarTareaEntrada>, ctx) => {
        try {
          const session = await deps.sessionService.start(await deps.currentActor(ctx), {
            taskId: args.tarea_id,
          });
          const salida = iniciarTareaSalida.parse({ sesion: toPublicSession(session, now()) });
          return {
            content: [{ type: "text", text: describeSession(salida.sesion) }],
            structuredContent: salida,
          };
        } catch (error) {
          return toolError(error);
        }
      },
    ),
  );
}
