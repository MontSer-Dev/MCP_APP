// Herramienta listar_presupuestos (Parte 11, T7; S2, S8a), visible para el modelo y para la App. Presupuestos
// de un cliente o de un proyecto con su estado. Todos los roles conocidos ven la lista básica; pedir inactivos
// o borrados no lo puede hacer quien no es Administración, y lo decide el servicio, no esta herramienta.
import {
  listarPresupuestosEntrada,
  listarPresupuestosSalida,
  MAX_PRESUPUESTOS_POR_RESPUESTA,
} from "../contracts.ts";
import { toolError } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { SCOPE_READ, type TaskServer } from "../tool-scopes.ts";
import { AVISO_DE_DATOS_CATALOGO, describeBudget } from "../untrusted-text.ts";
import { toPublicBudget } from "./catalog-projection.ts";
import type { CatalogToolDeps } from "./deps.ts";

type Deps = Pick<CatalogToolDeps, "budgetService" | "currentActor">;

export function registerListBudgets(server: TaskServer, deps: Deps) {
  claimToolName(server, "listar_presupuestos");
  return server.tool(
    {
      name: "listar_presupuestos",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_READ] }],
      description:
        "Lista los presupuestos de un cliente o de un proyecto, con su número, su estado y si están activos.",
      inputSchema: listarPresupuestosEntrada,
      outputSchema: listarPresupuestosSalida,
      annotations: { readOnlyHint: true },
    },
    async (args, ctx) => {
      try {
        const encontrados = await deps.budgetService.listBudgets(await deps.currentActor(ctx), {
          ...(args.cliente_id === undefined ? {} : { clientId: args.cliente_id }),
          ...(args.proyecto_id === undefined ? {} : { projectId: args.proyecto_id }),
          ...(args.incluir_inactivos === undefined
            ? {}
            : { includeInactive: args.incluir_inactivos }),
        });
        // Tope del contrato: la salida indica el total y, si hay más, se dice cómo acotar.
        const salida = listarPresupuestosSalida.parse({
          presupuestos: encontrados.slice(0, MAX_PRESUPUESTOS_POR_RESPUESTA).map(toPublicBudget),
          total: encontrados.length,
        });
        const cabecera = `Hay ${String(salida.total)} ${salida.total === 1 ? "presupuesto" : "presupuestos"}.`;
        const aviso =
          salida.presupuestos.length < salida.total
            ? [
                `Se muestran ${String(salida.presupuestos.length)}. Acota por proyecto para ver el resto.`,
              ]
            : [];
        const avisoDeDatos = salida.presupuestos.length > 0 ? [AVISO_DE_DATOS_CATALOGO] : [];
        const lineas = salida.presupuestos.map((p) => `- ${describeBudget(p)}`);
        return {
          content: [
            { type: "text", text: [cabecera, ...aviso, ...avisoDeDatos, ...lineas].join("\n") },
          ],
          structuredContent: salida,
        };
      } catch (error) {
        return toolError(error);
      }
    },
  );
}
