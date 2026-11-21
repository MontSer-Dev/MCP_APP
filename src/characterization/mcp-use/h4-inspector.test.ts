// Part 1 audit, H4: where is the Inspector mounted, in which environments, and how is it disabled?
// The MCPServer itself never mounts it: the CLI does, through @mcp-use/inspector's mountInspector at
// `${basePath}/inspector` (node_modules/@mcp-use/cli/dist/chunk-DZMW2TS4.js).
//   - `mcp-use dev`: mounted unless `--no-inspector` (commands/dev.js: `e.inspector !== false`).
//   - `mcp-use start`: mounted only with `--with-inspector` (start-3X4SQFCT.js).
// NODE_ENV does not take part in that decision. This test covers the server side only.
import { MCPServer } from "mcp-use";
import { afterEach, describe, expect, it } from "vitest";
import { send, SERVER_INFO } from "./harness.ts";

describe("H4: the server alone does not serve the Inspector", () => {
  const savedNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = savedNodeEnv;
  });

  it.each(["test", "development", "production"])(
    "answers 404 on /mcp/inspector with NODE_ENV=%s",
    async (nodeEnv) => {
      process.env.NODE_ENV = nodeEnv;
      const server = new MCPServer(SERVER_INFO);

      const response = await send(server, { method: "GET", path: "/mcp/inspector" });

      expect(response.status).toBe(404);
    },
  );

  it("control: the MCP endpoint of the same server does answer", async () => {
    const server = new MCPServer(SERVER_INFO);

    expect((await send(server)).status).toBe(200);
  });
});
