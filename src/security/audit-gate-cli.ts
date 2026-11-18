// CI entry point for the audit gate: `node src/security/audit-gate-cli.ts` (Node runs TypeScript
// natively). It replaces `npm audit --audit-level=high` in ci.yml. Exceptions live in
// .github/audit-exceptions.json; see docs/seguridad/excepciones-auditoria.md.
// This file always runs main() when loaded: no "is this the main module" guard that could skip
// the gate and let CI pass. Tests import the logic from audit-decision.ts instead.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { decide, failure, type GateDecision } from "./audit-decision.ts";

const EXCEPTIONS_FILE = ".github/audit-exceptions.json";

function runNpmAudit(): unknown {
  // npm audit exits non-zero whenever it finds advisories; only its JSON output matters here.
  const run = spawnSync("npm", ["audit", "--json"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (run.error) throw run.error;
  if (run.stdout.trim() === "") {
    throw new Error(`npm audit printed no JSON (exit code ${String(run.status)})`);
  }
  return JSON.parse(run.stdout) as unknown;
}

function main(): GateDecision {
  const today = new Date().toISOString().slice(0, 10);
  let exceptions: unknown;
  try {
    exceptions = JSON.parse(readFileSync(EXCEPTIONS_FILE, "utf8")) as unknown;
  } catch (error) {
    return failure(`read ${EXCEPTIONS_FILE}`, error);
  }
  try {
    return decide(runNpmAudit(), exceptions, today);
  } catch (error) {
    return failure("run npm audit", error);
  }
}

const decision = main();
for (const message of decision.messages) console.log(message);
process.exitCode = decision.exitCode;
