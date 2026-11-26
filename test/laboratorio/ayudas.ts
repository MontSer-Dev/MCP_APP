// Ayudas de las pruebas del laboratorio (Parte 9, C1): listar y llamar herramientas de un servidor del
// laboratorio por su manejador fetch, en el mismo proceso y sin puerto, con el arnés de la Parte 1.
import { callModern, type FetchHandler } from "../characterization/mcp-use/harness.ts";

export interface HerramientaListada {
  readonly name: string;
  readonly title?: string;
  readonly description?: string;
  readonly annotations?: Record<string, unknown>;
  readonly inputSchema: { readonly properties?: Record<string, unknown> };
}

export interface ResultadoLaboratorio {
  readonly content: { readonly type: string; readonly text: string }[];
  readonly isError?: boolean;
}

export async function listarHerramientas(server: FetchHandler): Promise<HerramientaListada[]> {
  const { message } = await callModern(server, "tools/list");
  const result = (message as { result?: { tools: HerramientaListada[] } }).result;
  if (result === undefined)
    throw new Error(`Sin resultado de tools/list: ${JSON.stringify(message)}`);
  return result.tools;
}

export async function herramienta(server: FetchHandler, name: string): Promise<HerramientaListada> {
  const encontrada = (await listarHerramientas(server)).find((tool) => tool.name === name);
  if (encontrada === undefined) throw new Error(`No existe la herramienta ${name}`);
  return encontrada;
}

export async function llamarHerramienta(
  server: FetchHandler,
  name: string,
  args: Record<string, unknown> = {},
): Promise<ResultadoLaboratorio> {
  const { message } = await callModern(server, "tools/call", { name, arguments: args }, name);
  const result = (message as { result?: ResultadoLaboratorio }).result;
  if (result === undefined) throw new Error(`Sin resultado de ${name}: ${JSON.stringify(message)}`);
  return result;
}

export function textoDe(resultado: ResultadoLaboratorio): string {
  return resultado.content.map((parte) => parte.text).join("\n");
}
