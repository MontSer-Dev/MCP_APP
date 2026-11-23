// Herramienta borrar_tarea (Parte 5, C5), solo para la App y en dos pasos (S1; V4.3; INT-001 e INT-002).
// Primer paso, sin permiso: comprueba con la política que el usuario puede borrar esa tarea y emite un permiso de un solo uso;
// no borra nada. Segundo paso, con el permiso: lo gasta y el dominio revalida la autorización antes del
// borrado lógico. El permiso va solo en los datos estructurados, nunca en el texto: si un host mostrara el
// texto al modelo, no vería el permiso (riesgo residual D-2). La visibilidad no sustituye a la autorización.
import { SCOPE_WRITE, type TaskServer } from "../tool-scopes.ts";
import type { DeletePermits } from "../../security/delete-permits.ts";
import { borrarTareaEntrada, borrarTareaSalida } from "../contracts.ts";
import { ToolFailure, toolError } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import type { TaskToolDeps } from "./deps.ts";
import type { z } from "zod";
import { audited } from "../audited-tool.ts";

export interface DeleteTaskDeps extends TaskToolDeps {
  readonly permits: DeletePermits;
}

// Un permiso caducado, reutilizado, de otra tarea, de otro usuario o inventado: el mismo mensaje para todos.
const permisoNoValido = (): ToolFailure =>
  new ToolFailure(
    "confirmacion_requerida",
    "La confirmación ha caducado o no es válida. Vuelve a intentarlo.",
  );

export function registerDeleteTask(server: TaskServer, deps: DeleteTaskDeps) {
  claimToolName(server, "borrar_tarea");
  return server.tool(
    {
      name: "borrar_tarea",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_WRITE] }],
      description:
        "Borra una tarea del usuario en dos pasos: pide un permiso y lo confirma la persona en la App.",
      inputSchema: borrarTareaEntrada,
      outputSchema: borrarTareaSalida,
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
      "borrar_tarea",
      async (args: z.infer<typeof borrarTareaEntrada>, ctx) => {
        try {
          const subject = await deps.currentSubject(ctx);
          // Sesión de Keycloak del token verificado (C9, D-5); nunca de los argumentos.
          const session = ctx.auth?.user.session;
          if (args.confirmacion === undefined) {
            await deps.taskService.checkDelete(subject, args.id);
            const permiso = deps.permits.issue(subject, args.id, session);
            return {
              content: [{ type: "text", text: "Confirma el borrado en la App." }],
              structuredContent: borrarTareaSalida.parse({
                resultado: "confirmacion_requerida",
                confirmacion: permiso.token,
                caduca_en: permiso.expiresAt.toISOString(),
              }),
            };
          }
          if (!deps.permits.consume(subject, args.id, args.confirmacion, session)) {
            throw permisoNoValido();
          }
          await deps.taskService.deleteTask(subject, args.id);
          return {
            content: [{ type: "text", text: "Tarea borrada." }],
            structuredContent: borrarTareaSalida.parse({ resultado: "borrada", id: args.id }),
          };
        } catch (error) {
          return toolError(error);
        }
      },
    ),
  );
}
