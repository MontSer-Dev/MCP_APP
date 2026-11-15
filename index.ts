import { MCPServer } from "mcp-use";

// Minimal MCP server (Part 0, T2). No tools yet: they arrive in later parts, through the domain layer
// and the authorization function described in CLAUDE.md.
const server = new MCPServer({
  name: "mcp-app-tareas",
  title: "Task manager",
  version: "0.1.0",
  description: "Task and time tracking MCP App",
});

export default server;
