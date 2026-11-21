import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { yamlEntries } from "../../src/privacy/yaml-block.js";

const readProjectFile = (name: string): string =>
  readFileSync(new URL(`../../${name}`, import.meta.url), "utf8");

const TELEMETRY_OFF = 'MCP_USE_ANONYMIZED_TELEMETRY: "false"';

describe("mcp-use telemetry is disabled", () => {
  it("in the environment of the dev container service (docker-compose.yml)", () => {
    const devEnvironment = yamlEntries(readProjectFile(".devcontainer/docker-compose.yml"), [
      "services:",
      "dev:",
      "environment:",
    ]);

    expect(devEnvironment).toContain(TELEMETRY_OFF);
  });

  it("in every CI job (workflow-level env in ci.yml)", () => {
    const workflowEnv = yamlEntries(readProjectFile(".github/workflows/ci.yml"), ["env:"]);

    expect(workflowEnv).toContain(TELEMETRY_OFF);
  });
});
