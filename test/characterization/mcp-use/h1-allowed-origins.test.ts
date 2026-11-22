// Part 1 audit, H1: does allowedOrigins validate Host, Origin or both? What if it is not set?
// Source: originValidationMiddleware and hostHeaderValidationResponse in
// node_modules/mcp-use/dist/index-node.js; options documented in dist/config.d.ts (allowedHosts,
// allowedOrigins). Spec 2026-07-28 (Streamable HTTP, Security): servers MUST validate Origin and
// answer 403 when it is present and invalid.
import { MCPServer } from "mcp-use";
import { describe, expect, it } from "vitest";
import { JSON_HEADERS, LEGACY_INITIALIZE, send, SERVER_INFO } from "./harness.ts";

const withOrigin = (origin: string) => ({ headers: { origin } });

describe("H1: Origin validation (allowedOrigins)", () => {
  it("does not validate Origin at all when allowedOrigins is not set", async () => {
    const server = new MCPServer(SERVER_INFO);

    const response = await send(server, withOrigin("https://evil.example"));

    expect(response.status).toBe(200);
  });

  it("rejects a foreign Origin with 403 when allowedOrigins is set", async () => {
    const server = new MCPServer({ ...SERVER_INFO, allowedOrigins: ["app.example"] });

    const response = await send(server, withOrigin("https://evil.example"));

    expect(response.status).toBe(403);
    expect(response.body).toContain("Invalid Origin: evil.example");
  });

  it("matches host names only: any scheme and any port of an allowed host pass", async () => {
    const server = new MCPServer({ ...SERVER_INFO, allowedOrigins: ["app.example"] });

    for (const origin of [
      "https://app.example",
      "http://app.example",
      "https://app.example:8443",
    ]) {
      expect((await send(server, withOrigin(origin))).status).toBe(200);
    }
  });

  it("rejects even the matching origin when an entry is written as a full origin", async () => {
    const server = new MCPServer({ ...SERVER_INFO, allowedOrigins: ["https://app.example"] });

    const response = await send(server, withOrigin("https://app.example"));

    expect(response.status).toBe(403);
  });

  it("always allows localhost on any port, and requests without Origin", async () => {
    const server = new MCPServer({ ...SERVER_INFO, allowedOrigins: ["app.example"] });

    expect((await send(server, withOrigin("http://localhost:3999"))).status).toBe(200);
    expect((await send(server)).status).toBe(200);
  });

  it("does not check Origin on GET requests", async () => {
    const server = new MCPServer({ ...SERVER_INFO, allowedOrigins: ["app.example"] });

    const response = await send(server, { method: "GET", ...withOrigin("https://evil.example") });

    expect(response.status).not.toBe(403);
  });
});

describe("H1: Host validation is a separate option (allowedHosts)", () => {
  it("rejects a foreign Host with 403 when allowedHosts is set", async () => {
    const server = new MCPServer({ ...SERVER_INFO, allowedHosts: ["api.example"] });

    // An explicit Host header: undici's Request adds none, and without one the 403 would only mean
    // "Missing Host header" (found by the Part 6 PR A verifier).
    const response = await server.fetch(
      new Request("http://evil.example/mcp", {
        method: "POST",
        headers: { host: "evil.example" },
        body: "{}",
      }),
    );

    expect(response.status).toBe(403);
    expect(await response.text()).toContain("Invalid Host: evil.example");
  });

  it("does not check Host through fetch when allowedHosts is not set", async () => {
    const server = new MCPServer(SERVER_INFO);

    const response = await server.fetch(
      new Request("http://evil.example/mcp", {
        method: "POST",
        headers: JSON_HEADERS,
        body: LEGACY_INITIALIZE,
      }),
    );

    expect(response.status).toBe(200);
  });
});
