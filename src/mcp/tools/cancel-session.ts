// Herramienta anular_sesion (Parte 12, T8; S4, S6.8, S8), SOLO para la App y solo para el propio técnico (ver la
// nota de visibilidad de corregir_sesion), y en DOS PASOS como borrar_tarea. Primer paso, sin permiso: el servicio
// comprueba con la política (rol, propiedad, mes abierto) que se puede anular, sin anular ni auditar, y el
// servidor emite un permiso de un solo uso; no se emite si no se puede anular. Segundo paso, con el permiso: lo
// gasta y el servicio revalida antes del borrado lógico y su auditoría (misma transacción). El permiso va ligado
// a persona, sesión de trabajo (tipo de recurso «sesion») y sesión de Keycloak, y solo en los datos
// estructurados, nunca en el texto que podría ver el modelo.
import type { z } from "zod";
import { audited } from "../audited-tool.ts";
import { scopedDeletePermits } from "../../security/delete-permits.ts";
import {
  anularSesionEntrada,
  anularSesionSalida,
  type CancelSessionDeps,
} from "../session-contracts.ts";
import { permisoDeBorradoNoValido, toolError } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { SCOPE_WRITE, type TaskServer } from "../tool-scopes.ts";

// Tipo de recurso del permiso: separa estos permisos de los de las tareas y los presupuestos en el almacén
// compartido (un permiso de tarea o de presupuesto no sirve para una sesión con el mismo identificador).
const RECURSO_PERMISO = "sesion";

export function registerCancelSession(server: TaskServer, deps: CancelSessionDeps) {
  claimToolName(server, "anular_sesion");
  const permits = scopedDeletePermits(deps.permits, RECURSO_PERMISO);
  return server.tool(
    {
      name: "anular_sesion",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_WRITE] }],
      description:
        "Anula (borrado lógico) una sesión propia del mes abierto, con auditoría, en dos pasos: " +
        "pide un permiso y lo confirma la persona en la App.",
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
          const actor = await deps.currentActor(ctx);
          // Sesión de Keycloak del token verificado (C9, D-5); nunca de los argumentos.
          const sid = ctx.auth?.user.session;
          if (args.confirmacion === undefined) {
            // Primero la política, después el permiso: no se emite si no se puede anular.
            await deps.sessionService.checkCancel(actor, args.sesion_id);
            const permiso = permits.issue(actor.id, args.sesion_id, sid);
            return {
              content: [{ type: "text", text: "Confirma la anulación en la App." }],
              structuredContent: anularSesionSalida.parse({
                status: "confirmacion_requerida",
                confirmacion: permiso.token,
                caduca_en: permiso.expiresAt.toISOString(),
              }),
            };
          }
          if (!permits.consume(actor.id, args.sesion_id, args.confirmacion, sid)) {
            throw permisoDeBorradoNoValido();
          }
          await deps.sessionService.cancel(actor, args.sesion_id);
          return {
            content: [{ type: "text", text: "Sesión anulada." }],
            structuredContent: anularSesionSalida.parse({
              status: "anulada",
              sesion_id: args.sesion_id,
            }),
          };
        } catch (error) {
          return toolError(error);
        }
      },
    ),
  );
}
