// Herramienta mi_equipo (Parte 12; S4, S6.11, S7, D14), visible para el modelo y para la App; abre el widget
// «Mi equipo», de SOLO LECTURA (no hay ninguna herramienta de escritura ligada a él). Entrada: el lunes de la
// semana (por defecto, el de la semana actual de Madrid). El servicio de horas decide con la función de
// autorización quién puede verlo: técnicos y Dirección reciben `no_autorizado`. La salida solo lleva alias.
import { type HoursToolDeps, miEquipoEntrada, miEquipoSalida } from "../hours-contracts.ts";
import { toolError } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { SCOPE_READ, type TaskServer } from "../tool-scopes.ts";
import { describeTeam, mondayOfWeek, resolveNames, toTeamOutput } from "./hours-projection.ts";

// Nombre de la vista en views/: el host la carga como ui://views/mi-equipo.html.
export const MY_TEAM_VIEW = "mi-equipo";

// CSP del widget: ningún dominio externo (se declara aunque coincida con el valor por defecto, CLAUDE.md).
export const MY_TEAM_VIEW_CSP = {
  connectDomains: [],
  resourceDomains: [],
  frameDomains: [],
  baseUriDomains: [],
} as const satisfies Record<string, readonly string[]>;

// Ningún permiso del sandbox: ni cámara, ni micrófono, ni ubicación, ni portapapeles.
export const MY_TEAM_VIEW_PERMISSIONS = {} as const;

export function registerMyTeam(server: TaskServer, deps: HoursToolDeps) {
  claimToolName(server, "mi_equipo");
  const now = deps.now ?? (() => new Date());
  return server.tool(
    {
      name: "mi_equipo",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_READ] }],
      description:
        "Abre «Mi equipo» (solo lectura): totales de la semana del equipo, horas por técnico (alias) y por " +
        "cliente, horas sin presupuesto y avisos de cronómetros abiertos más de 10 horas.",
      inputSchema: miEquipoEntrada,
      outputSchema: miEquipoSalida,
      annotations: { readOnlyHint: true },
      view: {
        name: MY_TEAM_VIEW,
        csp: {
          connectDomains: [...MY_TEAM_VIEW_CSP.connectDomains],
          resourceDomains: [...MY_TEAM_VIEW_CSP.resourceDomains],
          frameDomains: [...MY_TEAM_VIEW_CSP.frameDomains],
          baseUriDomains: [...MY_TEAM_VIEW_CSP.baseUriDomains],
        },
        permissions: { ...MY_TEAM_VIEW_PERMISSIONS },
      },
    },
    async (args, ctx) => {
      try {
        const monday = args.lunes ?? mondayOfWeek(now());
        const week = await deps.hoursService.teamWeek(await deps.currentActor(ctx), monday);
        const names = await resolveNames(deps.names, {
          taskIds: week.openOver10h.map((a) => a.taskId),
          clientIds: week.byClient.map((c) => c.clientId),
        });
        const salida = toTeamOutput(week, names);
        return {
          content: [{ type: "text", text: describeTeam(salida) }],
          structuredContent: salida,
        };
      } catch (error) {
        return toolError(error, deps.internalLog === undefined ? {} : { log: deps.internalLog });
      }
    },
  );
}
