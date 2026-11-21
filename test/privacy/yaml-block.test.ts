import { describe, expect, it } from "vitest";
import { yamlEntries } from "../../src/privacy/yaml-block.js";

const compose = [
  "services:",
  "  firewall:",
  "    environment:",
  '      OTHER: "1"',
  "  dev:",
  "    image: node",
  "    labels:",
  '      MISPLACED: "false"',
  "# a column-0 comment does not end the dev block",
  "    environment:",
  '      MCP_USE_ANONYMIZED_TELEMETRY: "false"',
  "      NESTED:",
  '        DEEP: "x"',
  "  db:",
  "    image: postgres",
].join("\n");

describe("yamlEntries", () => {
  it("returns the direct entries under a nested key path", () => {
    expect(yamlEntries(compose, ["services:", "dev:", "environment:"])).toEqual([
      'MCP_USE_ANONYMIZED_TELEMETRY: "false"',
      "NESTED:",
    ]);
  });

  it("does not return entries placed under a sibling key", () => {
    expect(yamlEntries(compose, ["services:", "dev:", "environment:"])).not.toContain(
      'MISPLACED: "false"',
    );
  });

  it("does not take a key with the same name from another block", () => {
    expect(yamlEntries(compose, ["services:", "firewall:", "environment:"])).toEqual([
      'OTHER: "1"',
    ]);
  });

  it("returns an empty list when the path does not exist", () => {
    expect(yamlEntries(compose, ["services:", "db:", "environment:"])).toEqual([]);
  });

  it("reads top-level keys", () => {
    const workflow = ["name: CI", "env:", '  FLAG: "false"', "jobs:", "  build:"].join("\n");

    expect(yamlEntries(workflow, ["env:"])).toEqual(['FLAG: "false"']);
  });
});
