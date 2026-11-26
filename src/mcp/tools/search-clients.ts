// Herramienta buscar_clientes (Parte 11, T7; S2, S3 prueba 1), visible para el modelo y para la App. Busca por
// parte del nombre, sin distinguir mayúsculas ni acentos, solo entre clientes ACTIVOS (D12), y devuelve
// ninguna, una o varias coincidencias para elegir. La identidad y el rol salen del contexto del servidor
// (currentActor), nunca de los argumentos; el permiso lo decide el servicio con la función de autorización.
import {
  buscarClientesEntrada,
  buscarClientesSalida,
  MAX_RESULTADOS_BUSQUEDA,
} from "../contracts.ts";
import { toolError } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { SCOPE_READ, type TaskServer } from "../tool-scopes.ts";
import { asData, AVISO_DE_DATOS_CATALOGO } from "../untrusted-text.ts";
import { type ClienteBusqueda, toClientSearch } from "./catalog-projection.ts";
import type { CatalogToolDeps } from "./deps.ts";

type Deps = Pick<CatalogToolDeps, "catalogService" | "currentActor">;

// Un cliente en una línea: el nombre como dato y el id al final, que es lo que usan las demás herramientas.
const linea = (cliente: ClienteBusqueda): string =>
  `- ${asData(cliente.nombre)} (id ${cliente.id})`;

export function registerSearchClients(server: TaskServer, deps: Deps) {
  claimToolName(server, "buscar_clientes");
  return server.tool(
    {
      name: "buscar_clientes",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_READ] }],
      description:
        "Busca clientes activos por parte del nombre, sin distinguir mayúsculas ni acentos. " +
        "Devuelve ninguna, una o varias coincidencias para elegir.",
      inputSchema: buscarClientesEntrada,
      outputSchema: buscarClientesSalida,
      annotations: { readOnlyHint: true },
    },
    async (args, ctx) => {
      try {
        const resultado = await deps.catalogService.searchClients(await deps.currentActor(ctx), {
          query: args.consulta,
        });
        if (resultado.status === "ninguna") {
          return {
            content: [{ type: "text", text: "No hay ningún cliente con ese nombre." }],
            structuredContent: buscarClientesSalida.parse({ status: "ninguna" }),
          };
        }
        if (resultado.status === "una") {
          const cliente = toClientSearch(resultado.client);
          return {
            content: [
              {
                type: "text",
                text: `Hay un cliente con ese nombre:\n${linea(cliente)}\n${AVISO_DE_DATOS_CATALOGO}`,
              },
            ],
            structuredContent: buscarClientesSalida.parse({ status: "una", cliente }),
          };
        }
        const clientes = resultado.clients.map(toClientSearch);
        const aviso = resultado.truncated
          ? [`Se muestran ${String(MAX_RESULTADOS_BUSQUEDA)}. Escribe más del nombre para acotar.`]
          : [];
        return {
          content: [
            {
              type: "text",
              text: [
                `Hay ${String(clientes.length)} clientes con ese nombre; elige uno.`,
                ...aviso,
                AVISO_DE_DATOS_CATALOGO,
                ...clientes.map(linea),
              ].join("\n"),
            },
          ],
          structuredContent: buscarClientesSalida.parse({
            status: "varias",
            clientes,
            truncated: resultado.truncated,
          }),
        };
      } catch (error) {
        return toolError(error);
      }
    },
  );
}
