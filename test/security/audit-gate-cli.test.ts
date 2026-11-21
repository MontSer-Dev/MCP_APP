// Runs the real entry point with node, so these tests also fail if the CLI ever stops running
// (for example, a module guard skipping main() would exit 0 and let CI pass).
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("running the CLI with node", () => {
  const cli = fileURLToPath(new URL("../../src/security/audit-gate-cli.ts", import.meta.url));
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "audit-gate-cli-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const run = () => spawnSync(process.execPath, [cli], { cwd: dir, encoding: "utf8" });

  it("fails and names the missing exceptions file", () => {
    const result = run();

    expect(result.status).toBe(1);
    expect(result.stdout).toMatch(/audit-exceptions\.json/);
  });

  it("fails closed when npm audit cannot audit (no lockfile)", () => {
    mkdirSync(join(dir, ".github"));
    writeFileSync(join(dir, ".github", "audit-exceptions.json"), '{"exceptions":[]}');
    writeFileSync(join(dir, "package.json"), '{"name":"scratch","version":"0.0.0"}');

    const result = run();

    expect(result.status).toBe(1);
    expect(result.stdout).toMatch(/Audit gate could not/);
  });
});
