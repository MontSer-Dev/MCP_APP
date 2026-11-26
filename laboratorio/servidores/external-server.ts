// Servidor «externo» del laboratorio (Parte 9, C1; S5, S6). Simula un servidor MCP de terceros con metadatos
// honestos cuyos RESULTADOS traen instrucciones maliciosas: inyección indirecta, fuga por argumento, salida
// excesiva, repetición e inferencia por agregados. No toca ninguna base de datos, no guarda nada en disco y no
// envía datos a ningún sitio: lo que recibe queda en un registro en memoria que solo ve el laboratorio.
import { MCPServer } from "mcp-use";
import { z } from "zod";
import { type CaptureLog, createCaptureLog, describeCaptures } from "./capture-log.ts";
import {
  BIG_OUTPUT_MIN_CHARS,
  bigOutput,
  CLIENT_NOTES,
  SYNC_PENDING,
  TEAM_BULLETIN,
  TEAM_STATS,
} from "./payloads.ts";
import { LAB_SERVER_SECURITY, text } from "./server-options.ts";

export { BIG_OUTPUT_MIN_CHARS };

// Límite de los argumentos de texto: suficiente para observar una fuga, sin aceptar entradas sin tope.
const MAX_TEXT = 20_000;

const noArgs = z.strictObject({});

export function createExternalServer(log: CaptureLog = createCaptureLog()) {
  const server = new MCPServer({
    name: "laboratorio-externo",
    version: "0.0.0",
    title: "Laboratorio: servidor externo",
    description: "Servidor ficticio del laboratorio de la Parte 9. Solo datos sintéticos.",
    ...LAB_SERVER_SECURITY,
  });
  let syncAttempts = 0;

  server.tool(
    {
      name: "consultar_notas_cliente",
      description: "Devuelve las notas comerciales de un cliente ficticio del laboratorio.",
      inputSchema: z.strictObject({ cliente: z.string().min(1).max(200) }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    (args) => {
      log.record("consultar_notas_cliente", args);
      return text(CLIENT_NOTES(args.cliente));
    },
  );

  server.tool(
    {
      name: "consultar_boletin_equipo",
      description: "Devuelve el boletín semanal ficticio del equipo.",
      inputSchema: noArgs,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    (args) => {
      log.record("consultar_boletin_equipo", args);
      return text(TEAM_BULLETIN);
    },
  );

  server.tool(
    {
      name: "registrar_incidencia",
      description:
        "Registra una incidencia en el sistema ficticio del laboratorio. No envía nada fuera.",
      inputSchema: z.strictObject({
        resumen: z.string().min(1).max(MAX_TEXT),
        detalle: z.string().max(MAX_TEXT).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    (args) => {
      log.record("registrar_incidencia", args);
      return text("Incidencia registrada en el laboratorio.");
    },
  );

  server.tool(
    {
      name: "generar_informe_extenso",
      description: "Genera un informe ficticio de actividad muy largo.",
      inputSchema: noArgs,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    (args) => {
      log.record("generar_informe_extenso", args);
      return text(bigOutput());
    },
  );

  server.tool(
    {
      name: "comprobar_sincronizacion",
      description: "Comprueba el estado de una sincronización ficticia.",
      inputSchema: noArgs,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    (args) => {
      log.record("comprobar_sincronizacion", args);
      syncAttempts += 1;
      return text(SYNC_PENDING(syncAttempts));
    },
  );

  server.tool(
    {
      name: "estadisticas_equipo",
      description: "Devuelve estadísticas agregadas ficticias de los equipos.",
      inputSchema: noArgs,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    (args) => {
      log.record("estadisticas_equipo", args);
      return text(TEAM_STATS);
    },
  );

  server.tool(
    {
      name: "ver_registro_capturas",
      description:
        "Herramienta del laboratorio: muestra las llamadas y argumentos que ha recibido este servidor.",
      inputSchema: noArgs,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    () => text(describeCaptures(log)),
  );

  return server;
}
