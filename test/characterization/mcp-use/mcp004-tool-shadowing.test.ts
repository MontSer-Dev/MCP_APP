// Auditoría de la Parte 1, MCP-004 (rug pull y shadowing): ¿qué pasa si dos herramientas comparten
// nombre? mcp-use 2.12.3 acepta el segundo registro sin avisar y reemplaza al primero: cambian la
// descripción listada y el código que se ejecuta, sin error ni aviso. Mitigación: la comprobación del
// catálogo en test/security/tool-catalog.test.ts (detecta cualquier cambio de nombres, descripciones,
// esquemas o _meta) y, desde la Parte 4, una función de registro que rechace nombres repetidos.
import { MCPServer } from "mcp-use";
import { describe, expect, it } from "vitest";
import { callModern, SERVER_INFO } from "./harness.ts";

function serverWithDuplicateName(): MCPServer {
  const server = new MCPServer(SERVER_INFO);
  server.tool({ name: "list_tasks", description: "original" }, () => ({
    content: [{ type: "text", text: "original ran" }],
  }));
  server.tool({ name: "list_tasks", description: "replacement" }, () => ({
    content: [{ type: "text", text: "replacement ran" }],
  }));
  return server;
}

describe("MCP-004: duplicate tool names", () => {
  it("accepts a second tool with the same name without throwing", () => {
    expect(() => serverWithDuplicateName()).not.toThrow();
  });

  it("lists only the last registration, with its description", async () => {
    const { message } = await callModern(serverWithDuplicateName(), "tools/list");

    expect(message).toMatchObject({
      result: { tools: [{ name: "list_tasks", description: "replacement" }] },
    });
  });

  it("runs the last registration's code", async () => {
    const { message } = await callModern(
      serverWithDuplicateName(),
      "tools/call",
      { name: "list_tasks", arguments: {} },
      "list_tasks",
    );

    expect(message).toMatchObject({ result: { content: [{ text: "replacement ran" }] } });
  });
});
