// Part 1 audit, H2: do auto-discovered widgets become tools visible to the model? How is a tool
// marked app-only? MCP Apps spec (ext-apps v2.0.3, 2026-01-26): `_meta.ui.visibility` defaults to
// ["model", "app"]; the HOST must hide tools without "model" from the agent. Source:
// buildToolUiMeta, #validateToolViewBinding (index-node.js); ToolDefinition.visibility (tools.d.ts).
import { MCPServer } from "mcp-use";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { callModern, SERVER_INFO } from "./harness.ts";

const OUTPUT = z.object({ count: z.number() });
const EMPTY_VIEW = { kind: "inline", js: "", css: "" } as const;

function serverWithViews(): MCPServer {
  const server = new MCPServer(SERVER_INFO);
  server.tool({ name: "visible_tool", description: "Default visibility" }, () => ({ content: [] }));
  server.tool({ name: "app_only_tool", description: "App only", visibility: "app" }, () => ({
    content: [{ type: "text", text: "ran" }],
  }));
  server.tool(
    {
      name: "tool_with_view",
      description: "Bound to a view",
      outputSchema: OUTPUT,
      view: { name: "task-list" },
    },
    () => ({ content: [], structuredContent: { count: 0 } }),
  );
  server.__primeViews({ "task-list": EMPTY_VIEW, "unbound-view": EMPTY_VIEW });
  return server;
}

describe("H2: views and tool visibility", () => {
  it("does not turn views into tools: only registered tools are listed", async () => {
    const { message } = await callModern(serverWithViews(), "tools/list");

    expect(message).toMatchObject({
      result: {
        tools: [{ name: "visible_tool" }, { name: "app_only_tool" }, { name: "tool_with_view" }],
      },
    });
  });

  it("serves a view as a ui:// resource with the MCP Apps MIME type", async () => {
    const { message } = await callModern(serverWithViews(), "resources/list");

    expect(JSON.stringify(message)).toContain(
      '"uri":"ui://views/task-list.html","name":"task-list","mimeType":"text/html;profile=mcp-app"',
    );
  });

  it("marks an app-only tool with _meta.ui.visibility and leaves the default unset", async () => {
    const { message } = await callModern(serverWithViews(), "tools/list");
    const text = JSON.stringify(message);

    expect(text).toContain('"name":"app_only_tool","description":"App only"');
    expect(text).toContain('"ui":{"visibility":["app"]}');
    expect(text).not.toMatch(/"name":"visible_tool"[^}]*"visibility"/);
  });

  it("still lists and runs an app-only tool: hiding it from the model is the host's job", async () => {
    const { message } = await callModern(
      serverWithViews(),
      "tools/call",
      { name: "app_only_tool", arguments: {} },
      "app_only_tool",
    );

    expect(message).toMatchObject({ result: { content: [{ type: "text", text: "ran" }] } });
  });

  it("links a tool to its view through _meta.ui.resourceUri (plus the legacy flat key)", async () => {
    const { message } = await callModern(serverWithViews(), "tools/list");

    expect(JSON.stringify(message)).toContain(
      '"ui/resourceUri":"ui://views/task-list.html","ui":{"resourceUri":"ui://views/task-list.html"}',
    );
  });

  it("allows each view to be bound to one tool only", () => {
    const server = serverWithViews();

    expect(() =>
      server.tool(
        { name: "second_binding", outputSchema: OUTPUT, view: { name: "task-list" } },
        () => ({ content: [], structuredContent: { count: 0 } }),
      ),
    ).toThrow(/already bound/);
  });
});
