import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const readProjectFile = (name: string): string =>
  readFileSync(new URL(`../../${name}`, import.meta.url), "utf8");

// Returns the lines of an indented YAML block, from its header to the next line at the same
// or lower indentation. Text-based on purpose: no YAML parser dependency is needed.
function yamlBlock(content: string, header: string): string[] {
  const lines = content.split("\n");
  const start = lines.findIndex((line) => line.trimEnd() === header);
  if (start === -1) return [];
  const indent = header.length - header.trimStart().length;
  const end = lines.findIndex(
    (line, i) => i > start && line.trim() !== "" && line.length - line.trimStart().length <= indent,
  );
  return lines.slice(start + 1, end === -1 ? undefined : end).map((line) => line.trim());
}

const TELEMETRY_OFF = 'MCP_USE_ANONYMIZED_TELEMETRY: "false"';

describe("mcp-use telemetry is disabled", () => {
  it("in the dev container service (docker-compose.yml)", () => {
    const devService = yamlBlock(readProjectFile(".devcontainer/docker-compose.yml"), "  dev:");

    expect(devService).toContain(TELEMETRY_OFF);
  });

  it("in every CI job (workflow-level env in ci.yml)", () => {
    const workflowEnv = yamlBlock(readProjectFile(".github/workflows/ci.yml"), "env:");

    expect(workflowEnv).toContain(TELEMETRY_OFF);
  });
});
