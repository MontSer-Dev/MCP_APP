// Registro de nombres de herramienta por servidor (Parte 5, C0; AM-17, tool shadowing). mcp-use acepta dos
// herramientas con el mismo nombre y se queda con la última (caracterización MCP-004): cada función de
// registro reserva su nombre aquí antes de llamar a server.tool, y un nombre repetido falla al arrancar.
import type { MCPServer } from "mcp-use";

const nombresPorServidor = new WeakMap<MCPServer, Set<string>>();

export function claimToolName(server: MCPServer, name: string): void {
  const nombres = nombresPorServidor.get(server) ?? new Set<string>();
  if (nombres.has(name)) throw new Error(`Herramienta duplicada: ${name}`);
  nombres.add(name);
  nombresPorServidor.set(server, nombres);
}
