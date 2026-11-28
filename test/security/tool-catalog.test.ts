// MCP-004 control (rug pull and shadowing): the tools this server exposes must match the reviewed
// catalog in tool-catalog.json. Any change to a name, title, description, schema, annotations or
// _meta fails this test, so the catalog has to be updated by hand and the change shows up in the PR
// diff for human review. Do not regenerate the file automatically.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { TaskServer } from "../../src/mcp/tool-scopes.ts";
import { conToken, entornoOAuthDePrueba } from "../auth/protected-server.ts";
import { callModern } from "../characterization/mcp-use/harness.ts";

const reviewedCatalog: unknown = JSON.parse(
  readFileSync(new URL("../../src/security/tool-catalog.json", import.meta.url), "utf8"),
);

// A view-bound tool makes mount throw unless the CLI built the views; tests prime an empty view instead
// (Part 1 harness, Part 4 C6). The catalog only covers tools/list, not the widget's contents.
// Part 7: index.ts needs the OAuth configuration (here, the test issuer) and tools/list needs a token.
let server: TaskServer;

beforeAll(async () => {
  entornoOAuthDePrueba();
  vi.resetModules();
  server = (await import("../../index.ts")).default;
  server.__primeViews({
    "lista-tareas": { kind: "inline", js: "", css: "" },
    "mi-trabajo": { kind: "inline", js: "", css: "" },
    "mi-equipo": { kind: "inline", js: "", css: "" },
    "informe-mensual": { kind: "inline", js: "", css: "" },
    "resumen-tareas": { kind: "inline", js: "", css: "" },
  });
});

afterAll(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("MCP-004: reviewed tool catalog", () => {
  it("exposes exactly the reviewed tools, with the reviewed metadata", async () => {
    const { message } = await callModern(server, "tools/list", {}, undefined, conToken());

    const listedTools = (message as { result?: { tools?: unknown } }).result?.tools;

    expect(listedTools).toEqual(reviewedCatalog);
  });
});
