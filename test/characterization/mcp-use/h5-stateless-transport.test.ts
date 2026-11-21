// Part 1 audit, H5: how does stateless mode work, and does it fit the MCP 2026-07-28 spec?
// Spec 2026-07-28 changelog: sessions and Mcp-Session-Id are removed; every request carries its
// protocol version in _meta; a header/body mismatch MUST be 400; an unsupported version returns
// UnsupportedProtocolVersionError. Source: SUPPORTED_MODERN_PROTOCOL_VERSIONS (index-node.js) and
// the `legacy` option in dist/config.d.ts ("stateless" by default, or "reject").
import { MCPServer } from "mcp-use";
import { describe, expect, it } from "vitest";
import { modernToolsList, send, SERVER_INFO } from "./harness.ts";

const MODERN_HEADERS = { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list" };

describe("H5: 2026-07-28 stateless requests", () => {
  it("serves a modern request without creating a session", async () => {
    const server = new MCPServer(SERVER_INFO);

    const response = await send(server, { headers: MODERN_HEADERS, body: modernToolsList() });

    expect(response.status).toBe(200);
    expect(response.headers.get("mcp-session-id")).toBeNull();
    expect(response.body).toContain('"io.modelcontextprotocol/serverInfo"');
  });

  it("ignores an Mcp-Session-Id sent by the client", async () => {
    const server = new MCPServer(SERVER_INFO);

    const response = await send(server, {
      headers: { ...MODERN_HEADERS, "mcp-session-id": "client-made-up" },
      body: modernToolsList(),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("mcp-session-id")).toBeNull();
  });

  it("requires the Mcp-Method header to match the body (400)", async () => {
    const server = new MCPServer(SERVER_INFO);

    const response = await send(server, {
      headers: { "mcp-protocol-version": "2026-07-28" },
      body: modernToolsList(),
    });

    expect(response.status).toBe(400);
    expect(response.body).toContain("Mcp-Method header is absent");
  });

  it("rejects a protocol version header that disagrees with the body (400)", async () => {
    const server = new MCPServer(SERVER_INFO);

    const response = await send(server, {
      headers: { ...MODERN_HEADERS, "mcp-protocol-version": "2025-11-25" },
      body: modernToolsList(),
    });

    expect(response.status).toBe(400);
  });

  it("answers an unsupported version with UnsupportedProtocolVersionError (-32022)", async () => {
    const server = new MCPServer(SERVER_INFO);

    const response = await send(server, {
      headers: { ...MODERN_HEADERS, "mcp-protocol-version": "2099-01-01" },
      body: modernToolsList("2099-01-01"),
    });

    expect(response.status).toBe(400);
    expect(response.body).toContain('"code":-32022');
  });
});

describe("H5: older clients (legacy option)", () => {
  it("serves them statelessly by default: no Mcp-Session-Id is issued", async () => {
    const server = new MCPServer(SERVER_INFO);

    const response = await send(server);

    expect(response.status).toBe(200);
    expect(response.headers.get("mcp-session-id")).toBeNull();
  });

  it("answers GET and DELETE with 204, not the 405 a 2026-only server should send", async () => {
    const server = new MCPServer(SERVER_INFO);

    expect((await send(server, { method: "GET" })).status).toBe(204);
    expect((await send(server, { method: "DELETE" })).status).toBe(204);
  });

  it('control: with legacy "reject" an older client is refused (-32022)', async () => {
    const server = new MCPServer({ ...SERVER_INFO, legacy: "reject" });

    const response = await send(server);

    expect(response.status).toBe(400);
    expect(response.body).toContain('"code":-32022');
  });
});
