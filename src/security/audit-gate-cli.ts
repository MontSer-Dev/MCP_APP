// CI entry point for the audit gate: `node src/security/audit-gate-cli.ts` (Node runs TypeScript
// natively). It replaces `npm audit --audit-level=high` in ci.yml. Exceptions live in
// .github/audit-exceptions.json; see docs/seguridad/excepciones-auditoria.md.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  type AuditException,
  evaluateAudit,
  type GateResult,
  MAX_EXCEPTION_DAYS,
} from "./audit-gate.ts";
import { parseAuditReport, parseExceptions } from "./audit-input.ts";

export interface GateDecision {
  readonly exitCode: 0 | 1;
  readonly messages: readonly string[];
}

const EXCEPTIONS_FILE = ".github/audit-exceptions.json";

function describeResult(result: GateResult, exceptions: readonly AuditException[]): string[] {
  const expiryOf = (id: string, packageName: string): string =>
    exceptions.find((e) => e.id === id && e.packageName === packageName)?.expires ?? "?";
  return [
    ...result.blocking.map((a) => `BLOCKED ${a.severity} ${a.id} in ${a.packageName}: ${a.title}`),
    ...result.excepted.map(
      (a) =>
        `EXCEPTED ${a.severity} ${a.id} in ${a.packageName} until ${expiryOf(a.id, a.packageName)}`,
    ),
    ...result.expired.map((e) => `EXPIRED exception ${e.id} for ${e.packageName} (${e.expires})`),
    ...result.unused.map((e) => `UNUSED exception ${e.id} for ${e.packageName}: remove it`),
    ...result.tooLong.map(
      (e) =>
        `TOO LONG exception ${e.id} for ${e.packageName} (${e.expires}): at most ${String(MAX_EXCEPTION_DAYS)} days`,
    ),
  ];
}

export function decide(reportJson: unknown, exceptionsJson: unknown, today: string): GateDecision {
  let result: GateResult;
  let exceptions: AuditException[];
  try {
    exceptions = parseExceptions(exceptionsJson);
    result = evaluateAudit(parseAuditReport(reportJson), exceptions, today);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown error";
    return { exitCode: 1, messages: [`Audit gate could not read its input: ${detail}`] };
  }
  const verdict = result.passed ? "Audit gate passed." : "Audit gate failed.";
  const messages = [...describeResult(result, exceptions), verdict];
  return { exitCode: result.passed ? 0 : 1, messages };
}

function runNpmAudit(): unknown {
  // npm audit exits non-zero whenever it finds advisories; only its JSON output matters here.
  const run = spawnSync("npm", ["audit", "--json"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(run.stdout) as unknown;
}

function main(): void {
  const today = new Date().toISOString().slice(0, 10);
  let decision: GateDecision;
  try {
    const exceptions = JSON.parse(readFileSync(EXCEPTIONS_FILE, "utf8")) as unknown;
    decision = decide(runNpmAudit(), exceptions, today);
  } catch {
    decision = { exitCode: 1, messages: ["Audit gate could not run npm audit or read its files."] };
  }
  for (const message of decision.messages) console.log(message);
  process.exitCode = decision.exitCode;
}

if (import.meta.main) main();
