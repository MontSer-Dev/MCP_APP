// Part 1 audit (C0): the characterization tests in this folder describe these exact versions.
// If any of them changes, this test fails on purpose: re-run the audit before trusting the new code.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const AUDITED_VERSIONS: Readonly<Record<string, string>> = {
  "mcp-use": "2.12.3",
  "@mcp-use/cli": "5.0.0",
  "@mcp-use/inspector": "20.3.28",
  "@modelcontextprotocol/server": "2.3.1",
  "@modelcontextprotocol/client": "2.3.1",
  "@modelcontextprotocol/core": "2.3.1",
  "@modelcontextprotocol/ext-apps": "2.0.3",
  hono: "4.13.18",
  jose: "6.2.17",
  oauth4webapi: "3.8.8",
};

interface LockfileEntry {
  readonly version?: string;
}

const readJson = (relativePath: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../../${relativePath}`, import.meta.url), "utf8"));

const lockedPackages = (
  readJson("package-lock.json") as { packages: Record<string, LockfileEntry> }
).packages;

describe("audited mcp-use surface", () => {
  it("declares the audited mcp-use version exactly in package.json", () => {
    const manifest = readJson("package.json") as { dependencies: Record<string, string> };

    expect(manifest.dependencies["mcp-use"]).toBe(AUDITED_VERSIONS["mcp-use"]);
  });

  it.each(Object.entries(AUDITED_VERSIONS))(
    "locks %s at the audited version %s",
    (name, version) => {
      expect(lockedPackages[`node_modules/${name}`]?.version).toBe(version);
    },
  );
});
