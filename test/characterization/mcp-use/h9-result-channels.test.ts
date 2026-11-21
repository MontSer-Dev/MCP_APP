// Part 1 audit, H9 and V4 reinforcement: what does a tool result send, and can the server keep data
// away from the model? MCP Apps spec (ext-apps v2.0.3): the View receives content, structuredContent
// and _meta in ui/notifications/tool-result; what the MODEL sees is decided by each host and cannot
// be tested from the server. V4: "_meta no es garantía de confidencialidad ni sustituto de
// autorización". Source: buildToolResultUiMeta (index-node.js).
// Theme: the React ThemeProvider applies host style variables via ext-apps (react/index.js); it is
// client-side and host-dependent. Telemetry: internal/usage.js posts to PostHog unless
// MCP_USE_ANONYMIZED_TELEMETRY=false, and skips NODE_ENV=test (covered by Part 0, T11).
import { MCPServer } from "mcp-use";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { callModern, SERVER_INFO } from "./harness.ts";

const OUTPUT = z.object({ count: z.number() });

function serverWithResult(): MCPServer {
  const server = new MCPServer(SERVER_INFO);
  server.tool({ name: "list_tasks", outputSchema: OUTPUT, view: { name: "task-list" } }, () => ({
    content: [{ type: "text", text: "Two tasks." }],
    structuredContent: { count: 2 },
    _meta: { widgetOnlyHint: "synthetic-value" },
  }));
  server.__primeViews({ "task-list": { kind: "inline", js: "", css: "" } });
  return server;
}

describe("H9 / V4: tool result channels", () => {
  it("sends content, structuredContent and _meta together in the same tools/call result", async () => {
    const { message } = await callModern(
      serverWithResult(),
      "tools/call",
      { name: "list_tasks", arguments: {} },
      "list_tasks",
    );

    expect(message).toMatchObject({
      result: {
        content: [{ type: "text", text: "Two tasks." }],
        structuredContent: { count: 2 },
        _meta: { widgetOnlyHint: "synthetic-value" },
      },
    });
  });

  it("adds the view link and server identity to the result _meta", async () => {
    const { message } = await callModern(
      serverWithResult(),
      "tools/call",
      { name: "list_tasks", arguments: {} },
      "list_tasks",
    );

    expect(message).toMatchObject({
      result: {
        _meta: {
          ui: { resourceUri: "ui://views/task-list.html" },
          "io.modelcontextprotocol/serverInfo": { name: SERVER_INFO.name },
        },
      },
    });
  });

  it("marks list results as not cacheable across users (ttlMs 0, cacheScope private)", async () => {
    const { message } = await callModern(serverWithResult(), "tools/list");

    expect(message).toMatchObject({ result: { ttlMs: 0, cacheScope: "private" } });
  });
});
