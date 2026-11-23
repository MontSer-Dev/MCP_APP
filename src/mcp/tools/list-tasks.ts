// Herramienta listar_tareas (Parte 4), visible para el modelo y para la App. Dos canales: un resumen en
// texto para el modelo y para clientes sin Apps, y datos estructurados con el contrato público.
// La identidad sale del contexto del servidor (currentSubject), nunca de los argumentos: la entrada es
// un objeto estricto que rechaza cualquier campo desconocido.
import { type CurrentSubject, SCOPE_READ, type TaskServer } from "../tool-scopes.ts";
import type { TaskService } from "../../domain/task-service.ts";
import { listarTareasEntrada, listarTareasSalida } from "../contracts.ts";
import { toListOutput } from "../task-projection.ts";
import { toolError } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { AVISO_DE_DATOS, describeTask } from "../untrusted-text.ts";

// Nombre de la vista en views/: el host la carga como ui://views/lista-tareas.html (H2).
export const LIST_VIEW = "lista-tareas";

// CSP del widget (Parte 4, prueba 3; H7): ningún dominio externo. mcp-use añade el origen del propio
// servidor a connectDomains y resourceDomains; las variables CSP_* también la amplían (se cierran en la
// Parte 8). Se declara aunque coincida con el valor por defecto (CLAUDE.md).
export const LIST_VIEW_CSP = {
  connectDomains: [],
  resourceDomains: [],
  frameDomains: [],
  baseUriDomains: [],
} as const satisfies Record<string, readonly string[]>;

// Ningún permiso del sandbox: ni cámara, ni micrófono, ni ubicación, ni portapapeles.
export const LIST_VIEW_PERMISSIONS = {} as const;

export interface ListTasksDeps {
  readonly taskService: TaskService;
  readonly currentSubject: CurrentSubject;
}

type Salida = ReturnType<typeof toListOutput>;

function summary({ tareas, total }: Salida): string {
  const cabecera = `Tienes ${String(total)} ${total === 1 ? "tarea" : "tareas"}.`;
  // Cada título va como dato no fiable (C5b): src/mcp/untrusted-text.ts.
  const lineas = tareas.map((tarea) => `- ${describeTask(tarea)}`);
  const avisoDeDatos = tareas.length > 0 ? [AVISO_DE_DATOS] : [];
  // Tope del contrato (MCP-003): si la página trae menos que el total, se dice cómo ver el resto.
  const aviso =
    tareas.length < total
      ? [`Se muestran ${String(tareas.length)}. Filtra por estado o prioridad para ver el resto.`]
      : [];
  return [cabecera, ...aviso, ...avisoDeDatos, ...lineas].join("\n");
}

// Devuelve la referencia de la herramienta: index.ts la exporta para que el widget tenga sus tipos
// (mcp-env.d.ts registra lo que exporta index.ts).
export function registerListTasks(server: TaskServer, deps: ListTasksDeps) {
  claimToolName(server, "listar_tareas");
  return server.tool(
    {
      name: "listar_tareas",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_READ] }],
      description: "Lista las tareas del usuario, con filtros opcionales por estado y prioridad.",
      inputSchema: listarTareasEntrada,
      outputSchema: listarTareasSalida,
      annotations: { readOnlyHint: true },
      view: {
        name: LIST_VIEW,
        csp: {
          connectDomains: [...LIST_VIEW_CSP.connectDomains],
          resourceDomains: [...LIST_VIEW_CSP.resourceDomains],
          frameDomains: [...LIST_VIEW_CSP.frameDomains],
          baseUriDomains: [...LIST_VIEW_CSP.baseUriDomains],
        },
        permissions: { ...LIST_VIEW_PERMISSIONS },
      },
    },
    async (args, ctx) => {
      // Parte 6, C8: como en las herramientas de escritura, un error interno sale genérico y con su
      // referencia; el detalle, solo en el registro interno.
      try {
        const page = await deps.taskService.listTasks(await deps.currentSubject(ctx), {
          ...(args.estado === undefined ? {} : { status: args.estado }),
          ...(args.prioridad === undefined ? {} : { priority: args.prioridad }),
        });
        const salida = toListOutput(page);
        return { content: [{ type: "text", text: summary(salida) }], structuredContent: salida };
      } catch (error) {
        return toolError(error);
      }
    },
  );
}
