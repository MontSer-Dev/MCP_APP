// Part 1 audit, MCP-004 (rug pull and shadowing): what happens when two tools share a name?
// mcp-use 2.12.3 accepts the second registration silently and it replaces the first: the listed
// description and the code that runs both change, with no error or warning. Mitigation: the tool
// catalog check in src/security/tool-catalog.test.ts (detects any change in names, descriptions,
// schemas or _meta) and, from Part 4, a registration helper that rejects duplicate names.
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
