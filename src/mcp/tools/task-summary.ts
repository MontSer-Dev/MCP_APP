// Herramienta resumen_tareas (cierre de la Parte 13; D2), visible para el modelo y para la App; abre el widget
// «Resumen de tareas», de SOLO LECTURA. Sin entrada. El servicio de resumen decide con la función de autorización
// quién puede verlo: solo Dirección y Administración; técnicos, responsables y rol nulo reciben `no_autorizado`.
// La salida son recuentos por estado y por cliente: nunca lleva técnicos, alias, títulos ni descripciones.
import {
  resumenTareasEntrada,
  resumenTareasSalida,
  type TaskSummaryToolDeps,
} from "../summary-contracts.ts";
import { toolError } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { SCOPE_READ, type TaskServer } from "../tool-scopes.ts";
import { resolveNames } from "./hours-projection.ts";
import { describeSummary, toSummaryOutput } from "./summary-projection.ts";

// Nombre de la vista en views/: el host la carga como ui://views/resumen-tareas.html.
export const TASK_SUMMARY_VIEW = "resumen-tareas";

// CSP del widget: ningún dominio externo (se declara aunque coincida con el valor por defecto, CLAUDE.md).
export const TASK_SUMMARY_VIEW_CSP = {
  connectDomains: [],
  resourceDomains: [],
  frameDomains: [],
  baseUriDomains: [],
} as const satisfies Record<string, readonly string[]>;

// Ningún permiso del sandbox: ni cámara, ni micrófono, ni ubicación, ni portapapeles.
export const TASK_SUMMARY_VIEW_PERMISSIONS = {} as const;

export function registerTaskSummary(server: TaskServer, deps: TaskSummaryToolDeps) {
  claimToolName(server, "resumen_tareas");
  return server.tool(
    {
      name: "resumen_tareas",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_READ] }],
      description:
        "Abre el resumen de tareas (solo lectura): cuántas tareas hay pendientes y completadas, cuántas " +
        "pendientes vencidas y el recuento por cliente. No incluye técnicos. Solo Dirección y Administración.",
      inputSchema: resumenTareasEntrada,
      outputSchema: resumenTareasSalida,
      annotations: { readOnlyHint: true },
      view: {
        name: TASK_SUMMARY_VIEW,
        csp: {
          connectDomains: [...TASK_SUMMARY_VIEW_CSP.connectDomains],
          resourceDomains: [...TASK_SUMMARY_VIEW_CSP.resourceDomains],
          frameDomains: [...TASK_SUMMARY_VIEW_CSP.frameDomains],
          baseUriDomains: [...TASK_SUMMARY_VIEW_CSP.baseUriDomains],
        },
        permissions: { ...TASK_SUMMARY_VIEW_PERMISSIONS },
      },
    },
    async (_args, ctx) => {
      try {
        const summary = await deps.summaryService.summary(await deps.currentActor(ctx));
        const names = await resolveNames(deps.names, {
          clientIds: summary.byClient.map((row) => row.clientId),
        });
        const salida = toSummaryOutput(summary, names.clients);
        return {
          content: [{ type: "text", text: describeSummary(salida) }],
          structuredContent: salida,
        };
      } catch (error) {
        return toolError(error, deps.internalLog === undefined ? {} : { log: deps.internalLog });
      }
    },
  );
}
