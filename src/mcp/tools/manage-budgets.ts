// Herramienta gestionar_presupuestos (Parte 11, T7; S2, S3 prueba 5, S8a), SOLO para la App y solo para
// Administración: crear, editar, desactivar, reactivar y borrar (borrado lógico, D10) presupuestos. El modelo
// no la ve en su lista porque el host respeta visibility ["app"] (H2); eso es una promesa del host, no un
// control: quien no es Administración recibe `no_autorizado` del servicio igual desde la App que desde el
// modelo, y no cambia nada. Un presupuesto con horas no se borra (lo decide el servicio).
import type { z } from "zod";
import { gestionarPresupuestosEntrada, gestionarPresupuestosSalida } from "../contracts.ts";
import { audited } from "../audited-tool.ts";
import { toolError, ToolFailure } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { SCOPE_WRITE, type CurrentActor, type TaskServer } from "../tool-scopes.ts";
import { AVISO_DE_DATOS_CATALOGO, describeBudget } from "../untrusted-text.ts";
import { toPublicBudget } from "./catalog-projection.ts";
import type { CatalogToolDeps } from "./deps.ts";

type Entrada = z.infer<typeof gestionarPresupuestosEntrada>;
type Salida = z.infer<typeof gestionarPresupuestosSalida>;
type Actor = Awaited<ReturnType<CurrentActor>>;
type Servicio = CatalogToolDeps["budgetService"];

// El esquema ya exige estos campos para cada operación (superRefine); esto es la comprobación de tipos y una
// segunda defensa: un campo que falte llega como entrada no válida, nunca como un valor inventado.
function requerido<T>(valor: T | undefined): T {
  if (valor === undefined) throw new ToolFailure("entrada_invalida", "La operación no es válida.");
  return valor;
}

async function ejecutar(servicio: Servicio, actor: Actor, args: Entrada): Promise<Salida> {
  switch (args.operacion) {
    case "crear":
      return guardado(
        await servicio.createBudget(actor, {
          number: requerido(args.numero),
          clientId: requerido(args.cliente_id),
          ...(args.proyecto_id === undefined || args.proyecto_id === null
            ? {}
            : { projectId: args.proyecto_id }),
        }),
      );
    case "editar":
      return guardado(
        await servicio.editBudget(actor, requerido(args.id), {
          ...(args.numero === undefined ? {} : { number: args.numero }),
          ...(args.cliente_id === undefined ? {} : { clientId: args.cliente_id }),
          ...(args.proyecto_id === undefined ? {} : { projectId: args.proyecto_id }),
          ...(args.estado === undefined ? {} : { status: args.estado }),
        }),
      );
    case "desactivar":
      return guardado(await servicio.deactivateBudget(actor, requerido(args.id)));
    case "reactivar":
      return guardado(await servicio.reactivateBudget(actor, requerido(args.id)));
    case "borrar": {
      const id = requerido(args.id);
      await servicio.deleteBudget(actor, id);
      return { status: "borrado", id };
    }
  }
}

const guardado = (presupuesto: Parameters<typeof toPublicBudget>[0]): Salida => ({
  status: "guardado",
  presupuesto: toPublicBudget(presupuesto),
});

function texto(salida: Salida): string {
  return salida.status === "borrado"
    ? "Presupuesto borrado."
    : `Guardado: ${describeBudget(salida.presupuesto)}\n${AVISO_DE_DATOS_CATALOGO}`;
}

// Acciones de auditoría existentes (S4): crear es crear, borrar es borrar y el resto son cambios.
const accionDe = (args: Entrada): "crear" | "editar" | "borrar" => {
  if (args.operacion === "crear") return "crear";
  return args.operacion === "borrar" ? "borrar" : "editar";
};

export function registerManageBudgets(server: TaskServer, deps: CatalogToolDeps) {
  claimToolName(server, "gestionar_presupuestos");
  return server.tool(
    {
      name: "gestionar_presupuestos",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_WRITE] }],
      description:
        "Crea, edita, desactiva, reactiva o borra presupuestos. Solo Administración; " +
        "un presupuesto con horas no se borra, se desactiva.",
      inputSchema: gestionarPresupuestosEntrada,
      outputSchema: gestionarPresupuestosSalida,
      visibility: "app",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    audited(deps, accionDe, "gestionar_presupuestos", async (args: Entrada, ctx) => {
      try {
        const actor = await deps.currentActor(ctx);
        const salida = gestionarPresupuestosSalida.parse(
          await ejecutar(deps.budgetService, actor, args),
        );
        return {
          content: [{ type: "text", text: texto(salida) }],
          structuredContent: salida,
        };
      } catch (error) {
        return toolError(error);
      }
    }),
  );
}
