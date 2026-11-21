// Part 1 audit, H6: which network interface does mcp-use 2.12.3 listen on by default?
// Source: DEFAULT_LISTEN_HOST and resolveListenHost in node_modules/mcp-use/dist/index-node.js
// (precedence: listen(_, { host }) > HOST env > config.host > "127.0.0.1").
import { MCPServer } from "mcp-use";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { externalIPv4, postOverSocket, SERVER_INFO } from "./harness.ts";

describe("H6: default listen interface", () => {
  let savedHost: string | undefined;
  let server: MCPServer | undefined;

  beforeEach(() => {
    savedHost = process.env.HOST;
    delete process.env.HOST;
  });

  afterEach(async () => {
    await server?.close();
    server = undefined;
    if (savedHost !== undefined) process.env.HOST = savedHost;
  });

  it("listens only on 127.0.0.1 when no host is configured", async () => {
    const external = externalIPv4();
    expect(external).toBeDefined();
    server = new MCPServer(SERVER_INFO);
    const { port } = await server.listen(0);

    expect(await postOverSocket("127.0.0.1", port)).toMatchObject({ status: 200 });
    expect(await postOverSocket(external ?? "", port)).toEqual({ error: "ECONNREFUSED" });
  });

  it("rejects a foreign Host header on the default loopback listener (DNS rebinding)", async () => {
    server = new MCPServer(SERVER_INFO);
    const { port } = await server.listen(0);

    const result = await postOverSocket("127.0.0.1", port, { host: "evil.example" });

    expect(result).toMatchObject({ status: 403 });
    expect(JSON.stringify(result)).toContain("Invalid Host: evil.example");
  });

  it("control: on 0.0.0.0 without allowedHosts it is reachable and does not check Host", async () => {
    const external = externalIPv4() ?? "";
    server = new MCPServer(SERVER_INFO);
    const { port } = await server.listen(0, { host: "0.0.0.0" });

    expect(await postOverSocket(external, port)).toMatchObject({ status: 200 });
    expect(await postOverSocket(external, port, { host: "evil.example" })).toMatchObject({
      status: 200,
    });
  });
});
