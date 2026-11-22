// MCP-004 control (rug pull and shadowing): the tools this server exposes must match the reviewed
// catalog in tool-catalog.json. Any change to a name, title, description, schema, annotations or
// _meta fails this test, so the catalog has to be updated by hand and the change shows up in the PR
// diff for human review. Do not regenerate the file automatically.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import server from "../../index.ts";
import { callModern } from "../characterization/mcp-use/harness.ts";

const reviewedCatalog: unknown = JSON.parse(
  readFileSync(new URL("../../src/security/tool-catalog.json", import.meta.url), "utf8"),
);

// A view-bound tool makes mount throw unless the CLI built the views; tests prime an empty view instead
// (Part 1 harness, Part 4 C6). The catalog only covers tools/list, not the widget's contents.
server.__primeViews({ "lista-tareas": { kind: "inline", js: "", css: "" } });

describe("MCP-004: reviewed tool catalog", () => {
  it("exposes exactly the reviewed tools, with the reviewed metadata", async () => {
    const { message } = await callModern(server, "tools/list");

    const listedTools = (message as { result?: { tools?: unknown } }).result?.tools;

    expect(listedTools).toEqual(reviewedCatalog);
  });
});
