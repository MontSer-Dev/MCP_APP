// Herramienta corregir_sesion (Parte 12, T8; S4, S6.8, S8), SOLO para la App y solo para el propio técnico: el
// modelo no la ve en su lista porque el host respeta visibility ["app"] (H2); eso es una promesa del host, no
// un control: quien no es el técnico propietario recibe `no_autorizado` o «no encontrada» del servicio igual
// desde la App que desde el modelo. Cambia el inicio o el fin (ISO UTC) de una sesión propia del mes abierto;
// el servicio guarda el cambio y su auditoría (valor anterior y nuevo) en una sola transacción.
import type { z } from "zod";
import { audited } from "../audited-tool.ts";
import {
  corregirSesionEntrada,
  corregirSesionSalida,
  type SessionToolDeps,
} from "../session-contracts.ts";
import { toolError } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { SCOPE_WRITE, type TaskServer } from "../tool-scopes.ts";
import { describeSession, toPublicSession } from "./session-projection.ts";

export function registerCorrectSession(server: TaskServer, deps: SessionToolDeps) {
  claimToolName(server, "corregir_sesion");
  const now = deps.now ?? (() => new Date());
  return server.tool(
    {
      name: "corregir_sesion",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_WRITE] }],
      description:
        "Cambia el inicio o el fin de una sesión propia del mes abierto, con auditoría del valor anterior y nuevo.",
      inputSchema: corregirSesionEntrada,
      outputSchema: corregirSesionSalida,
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
      "corregir_sesion",
      async (args: z.infer<typeof corregirSesionEntrada>, ctx) => {
        try {
          const session = await deps.sessionService.correct(
            await deps.currentActor(ctx),
            args.sesion_id,
            {
              ...(args.inicio === undefined ? {} : { startedAt: new Date(args.inicio) }),
              ...(args.fin === undefined ? {} : { endedAt: new Date(args.fin) }),
            },
          );
          const salida = corregirSesionSalida.parse({ sesion: toPublicSession(session, now()) });
          return {
            content: [
              { type: "text", text: `Sesión corregida. ${describeSession(salida.sesion)}` },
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
