// Herramienta anular_sesion (Parte 12, T8; S4, S6.8, S8), SOLO para la App y solo para el propio técnico (ver la
// nota de visibilidad de corregir_sesion). Borrado lógico de una sesión propia del mes abierto, con auditoría en
// la misma transacción. El servicio decide los permisos y el mes.
import type { z } from "zod";
import { audited } from "../audited-tool.ts";
import {
  anularSesionEntrada,
  anularSesionSalida,
  type SessionToolDeps,
} from "../session-contracts.ts";
import { toolError } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { SCOPE_WRITE, type TaskServer } from "../tool-scopes.ts";

export function registerCancelSession(server: TaskServer, deps: SessionToolDeps) {
  claimToolName(server, "anular_sesion");
  return server.tool(
    {
      name: "anular_sesion",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_WRITE] }],
      description: "Anula (borrado lógico) una sesión propia del mes abierto, con auditoría.",
      inputSchema: anularSesionEntrada,
      outputSchema: anularSesionSalida,
      visibility: "app",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    audited(
      deps,
      "borrar",
      "anular_sesion",
      async (args: z.infer<typeof anularSesionEntrada>, ctx) => {
        try {
          await deps.sessionService.cancel(await deps.currentActor(ctx), args.sesion_id);
          const salida = anularSesionSalida.parse({ anulada: true, sesion_id: args.sesion_id });
          return {
            content: [{ type: "text", text: "Sesión anulada." }],
            structuredContent: salida,
          };
        } catch (error) {
          return toolError(error);
        }
      },
    ),
  );
}
