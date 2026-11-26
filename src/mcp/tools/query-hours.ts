// Herramienta consultar_horas (Parte 12; S4, S8, D1, D2), visible para el modelo y para la App. Horas dentro del
// ámbito del rol: lo decide el servicio de horas con la función de autorización, no esta herramienta. La
// entrada es estricta y no lleva propietario ni alias; la salida lleva solo los campos autorizados. Dirección
// recibe resúmenes salvo que indique un motivo, que queda auditado por el servicio.
import {
  consultarHorasEntrada,
  consultarHorasSalida,
  type HoursToolDeps,
} from "../hours-contracts.ts";
import { toolError } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { SCOPE_READ, type TaskServer } from "../tool-scopes.ts";
import { describeHours, toHoursOutput } from "./hours-projection.ts";

export function registerQueryHours(server: TaskServer, deps: HoursToolDeps) {
  claimToolName(server, "consultar_horas");
  return server.tool(
    {
      name: "consultar_horas",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_READ] }],
      description:
        "Consulta las horas imputadas dentro del ámbito del rol, entre dos días (hora de Madrid), con filtros " +
        "opcionales por cliente, proyecto y presupuesto. Dirección recibe resúmenes; el detalle por técnico " +
        "exige indicar un motivo, que queda registrado.",
      inputSchema: consultarHorasEntrada,
      outputSchema: consultarHorasSalida,
      annotations: { readOnlyHint: true },
    },
    async (args, ctx) => {
      try {
        const resultado = await deps.hoursService.query(
          await deps.currentActor(ctx),
          {
            from: args.desde,
            to: args.hasta,
            ...(args.cliente_id === undefined ? {} : { clientId: args.cliente_id }),
            ...(args.proyecto_id === undefined ? {} : { projectId: args.proyecto_id }),
            ...(args.presupuesto_id === undefined ? {} : { budgetId: args.presupuesto_id }),
          },
          args.motivo,
        );
        const salida = toHoursOutput(resultado);
        return {
          content: [{ type: "text", text: describeHours(salida, args.desde, args.hasta) }],
          structuredContent: salida,
        };
      } catch (error) {
        return toolError(error, deps.internalLog === undefined ? {} : { log: deps.internalLog });
      }
    },
  );
}
