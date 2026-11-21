// Part 1 audit, H7: how is the CSP of a widget declared? Source: ToolViewConfig.csp (tools.d.ts),
// buildResourceUiMeta / buildMergedResourceCsp (index-node.js), env docs in views/csp-env.d.ts.
// Merge order: author values, then CSP_* env vars, then the server origin (MCP_URL or the request).
// The host applies the CSP; the server only declares it in the resource's _meta.ui.csp.
import { MCPServer } from "mcp-use";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { callModern, SERVER_INFO } from "./harness.ts";

const OUTPUT = z.object({ count: z.number() });
const VIEW_URI = "ui://views/task-list.html";

function serverWithView(csp?: { connectDomains: string[] }): MCPServer {
  const server = new MCPServer(SERVER_INFO);
  server.tool(
    {
      name: "tool_with_view",
      outputSchema: OUTPUT,
      view: csp === undefined ? { name: "task-list" } : { name: "task-list", csp },
    },
    () => ({ content: [], structuredContent: { count: 0 } }),
  );
  server.__primeViews({ "task-list": { kind: "inline", js: "", css: "" } });
  return server;
}

async function declaredCsp(server: MCPServer): Promise<unknown> {
  const { message } = await callModern(server, "resources/read", { uri: VIEW_URI }, VIEW_URI);
  return message;
}

describe("H7: widget CSP", () => {
  const savedConnect = process.env.CSP_CONNECT_DOMAINS;

  afterEach(() => {
    if (savedConnect === undefined) delete process.env.CSP_CONNECT_DOMAINS;
    else process.env.CSP_CONNECT_DOMAINS = savedConnect;
  });

  it("by default allows only the server's own origin, and no frames or base URIs", async () => {
    expect(await declaredCsp(serverWithView())).toMatchObject({
      result: {
        contents: [
          {
            uri: VIEW_URI,
            _meta: {
              ui: {
                csp: {
                  connectDomains: ["http://localhost"],
                  resourceDomains: ["http://localhost"],
                  frameDomains: [],
                  baseUriDomains: [],
                },
              },
            },
          },
        ],
      },
    });
  });

  it("adds the domains declared on the tool's view, keeping the server origin", async () => {
    const message = await declaredCsp(serverWithView({ connectDomains: ["https://api.example"] }));

    expect(message).toMatchObject({
      result: {
        contents: [
          {
            _meta: { ui: { csp: { connectDomains: ["https://api.example", "http://localhost"] } } },
          },
        ],
      },
    });
  });

  it("also takes domains from the CSP_CONNECT_DOMAINS environment variable", async () => {
    process.env.CSP_CONNECT_DOMAINS = "https://env.example";

    const message = JSON.stringify(await declaredCsp(serverWithView()));

    expect(message).toContain("https://env.example");
  });
});
