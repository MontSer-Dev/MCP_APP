// Turns the raw audit report and exceptions file into the gate's exit code and log lines.
// Kept apart from audit-gate-cli.ts so that tests can import it without running the CLI.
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

export const failure = (what: string, error: unknown): GateDecision => {
  const detail = error instanceof Error ? error.message : "unknown error";
  return { exitCode: 1, messages: [`Audit gate could not ${what}: ${detail}`] };
};

export function decide(reportJson: unknown, exceptionsJson: unknown, today: string): GateDecision {
  let result: GateResult;
  let exceptions: AuditException[];
  try {
    exceptions = parseExceptions(exceptionsJson);
    result = evaluateAudit(parseAuditReport(reportJson), exceptions, today);
  } catch (error) {
    return failure("read its input", error);
  }
  const verdict = result.passed ? "Audit gate passed." : "Audit gate failed.";
  const messages = [...describeResult(result, exceptions), verdict];
  return { exitCode: result.passed ? 0 : 1, messages };
}
