// Part 1 audit, H3 and AUTH-003: does the built-in OAuth validate signature, issuer, expiry and
// audience? Which routes does it create and which role does the server take?
// Source: createJwtVerifier (dist/chunk-4ICJVJOI.js: jose jwtVerify with issuer, requiredClaims
// ["exp","sub"], resource/audience binding; `algorithms` unset by default) and oauthCustomProvider
// (dist/oauth/provider.d.ts). The oauthProxy mode (server as its own authorization server, with
// dynamic client registration and CIMD) is documented from source, not exercised here.
// Keys are generated at test time and claims are synthetic.
import { createHmac, generateKeyPairSync, type KeyObject, sign } from "node:crypto";
import { createServer, type Server } from "node:http";
import { MCPServer } from "mcp-use";
import { createJwtVerifier, oauthCustomProvider } from "mcp-use/oauth";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { callModern, type FetchHandler, send, SERVER_INFO } from "./harness.ts";

const RESOURCE = "http://localhost/mcp";
const signingKeys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const strangerKeys = generateKeyPairSync("rsa", { modulusLength: 2048 });

const base64url = (value: unknown): string =>
  Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

function token(
  payload: Record<string, unknown>,
  key: KeyObject | Buffer | "none" = signingKeys.privateKey,
  header: Record<string, unknown> = { alg: "RS256", typ: "JWT", kid: "k1" },
): string {
  const data = `${base64url(header)}.${base64url(payload)}`;
  if (key === "none") return `${data}.`;
  if (Buffer.isBuffer(key))
    return `${data}.${createHmac("sha256", key).update(data).digest("base64url")}`;
  return `${data}.${sign("sha256", Buffer.from(data), key).toString("base64url")}`;
}

describe("H3 / AUTH-003: built-in OAuth as a resource server", () => {
  let jwksServer: Server;
  let issuer = "";
  let claims: Record<string, unknown> = {};
  let lastVerifiedClientId: string | undefined;

  const protectedServer = (requiredScopes?: string[]) => {
    const server = new MCPServer({
      ...SERVER_INFO,
      oauth: oauthCustomProvider({
        resource: RESOURCE,
        ...(requiredScopes === undefined ? {} : { requiredScopes }),
        createTokenVerifier: (resource) =>
          createJwtVerifier({ issuer, jwksUrl: new URL(`${issuer}/jwks`), resource }),
        oauthMetadata: {
          issuer,
          authorization_endpoint: `${issuer}/authorize`,
          token_endpoint: `${issuer}/token`,
          response_types_supported: ["code"],
        },
        mapAuthInfo: (authInfo) => {
          lastVerifiedClientId = authInfo.clientId;
          return { user: { id: "mapped" }, payload: {}, permissions: [] };
        },
      }),
    });
    server.tool({ name: "ping" }, () => ({ content: [{ type: "text", text: "pong" }] }));
    return server;
  };

  const callWith = (server: FetchHandler, bearer?: string) =>
    callModern(
      server,
      "tools/call",
      { name: "ping", arguments: {} },
      "ping",
      bearer === undefined ? {} : { authorization: `Bearer ${bearer}` },
    );

  beforeAll(async () => {
    const jwk = {
      ...signingKeys.publicKey.export({ format: "jwk" }),
      kid: "k1",
      alg: "RS256",
      use: "sig",
    };
    jwksServer = createServer((_request, response) => {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({ keys: [jwk] }));
    });
    await new Promise<void>((resolve) => jwksServer.listen(0, "127.0.0.1", resolve));
    const address = jwksServer.address();
    issuer = `http://localhost:${String(typeof address === "object" && address ? address.port : 0)}`;
    const now = Math.floor(Date.now() / 1000);
    claims = {
      iss: issuer,
      sub: "synthetic-user-1",
      aud: RESOURCE,
      iat: now,
      exp: now + 300,
      scope: "tasks:read",
    };
  });

  afterAll(() => {
    jwksServer.close();
  });

  it("answers 401 without a token, pointing to the protected-resource metadata", async () => {
    const response = await callWith(protectedServer());

    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain(
      'resource_metadata="http://localhost/.well-known/oauth-protected-resource/mcp"',
    );
  });

  it("serves protected-resource metadata naming the authorization server", async () => {
    const response = await send(protectedServer(), {
      method: "GET",
      path: "/.well-known/oauth-protected-resource/mcp",
    });

    expect(response.status).toBe(200);
    expect(JSON.parse(response.body)).toEqual({
      resource: RESOURCE,
      authorization_servers: [issuer],
    });
  });

  it("creates no authorization endpoints of its own (resource-server role)", async () => {
    for (const path of ["/authorize", "/token", "/mcp/oauth/authorize", "/register"]) {
      expect((await send(protectedServer(), { method: "GET", path })).status).toBe(404);
    }
  });

  it("accepts a token with valid signature, issuer, audience and expiry", async () => {
    const response = await callWith(protectedServer(), token(claims));

    expect(response.status).toBe(200);
    expect(response.message).toMatchObject({ result: { content: [{ text: "pong" }] } });
  });

  it.each([
    ["a signature from another key", () => token(claims, strangerKeys.privateKey)],
    ["an expired token", () => token({ ...claims, exp: Math.floor(Date.now() / 1000) - 10 })],
    ["a token without exp", () => token({ ...claims, exp: undefined })],
    ["a token from another issuer", () => token({ ...claims, iss: "http://localhost:1" })],
    ["alg none", () => token(claims, "none", { alg: "none", typ: "JWT" })],
    [
      "HS256 signed with the public key (algorithm confusion)",
      () =>
        token(claims, Buffer.from(signingKeys.publicKey.export({ format: "pem", type: "spki" })), {
          alg: "HS256",
          typ: "JWT",
          kid: "k1",
        }),
    ],
  ])("rejects %s with 401", async (_label, makeToken) => {
    const response = await callWith(protectedServer(), makeToken());

    expect(response.status).toBe(401);
    expect(response.message).toMatchObject({ error: "invalid_token" });
  });

  it("AUTH-003: rejects a token whose audience is another MCP server", async () => {
    const response = await callWith(
      protectedServer(),
      token({ ...claims, aud: "https://other-mcp.example/mcp" }),
    );

    expect(response.status).toBe(401);
    expect(response.message).toMatchObject({
      error_description: "Token audience does not include the protected resource",
    });
  });

  it("AUTH-003: rejects a token whose resource claim is another MCP server", async () => {
    const response = await callWith(
      protectedServer(),
      token({ ...claims, resource: "https://other-mcp.example/mcp" }),
    );

    expect(response.status).toBe(401);
  });

  it("V4 provenance: the only verified caller identity is the token's client_id", async () => {
    lastVerifiedClientId = undefined;

    await callWith(protectedServer(), token({ ...claims, client_id: "synthetic-host-app" }));

    expect(lastVerifiedClientId).toBe("synthetic-host-app");
  });

  it("enforces endpoint-wide requiredScopes", async () => {
    const response = await callWith(protectedServer(["tasks:write"]), token(claims));

    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toContain("insufficient_scope");
  });
});
