import { MCPServer } from "mcp-use";

import { SERVER_INFO } from "./src/config/server-info.js";

// Minimal MCP server (Part 0, T2). No tools yet: they arrive in later parts, through the domain layer
// and the authorization function described in CLAUDE.md.
const server = new MCPServer(SERVER_INFO);

export default server;
