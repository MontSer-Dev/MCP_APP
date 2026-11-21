import { describe, expect, it } from "vitest";

import { SERVER_INFO } from "../../src/config/server-info.js";

describe("SERVER_INFO", () => {
  it("identifies the MCP server with its name, title, version and description", () => {
    expect(SERVER_INFO).toEqual({
      name: "mcp-app-tareas",
      title: "Task manager",
      version: "0.1.0",
      description: "Task and time tracking MCP App",
    });
  });
});
