// CI gate for npm audit with expiring, per-advisory exceptions (Part 0, deps-audit task).
// Any high or critical advisory blocks the build unless an exception names that exact advisory
// and package and has not expired. Expired or unused exceptions also block, so none outlives
// its reason, and so does an exception set to expire more than 30 days ahead.

export const SEVERITIES = ["info", "low", "moderate", "high", "critical"] as const;

export type Severity = (typeof SEVERITIES)[number];

export interface Advisory {
  readonly id: string;
  readonly packageName: string;
  readonly severity: Severity;
  readonly title: string;
}

export interface AuditException {
  readonly id: string;
  readonly packageName: string;
  readonly reason: string;
  // Last day the exception is valid, as YYYY-MM-DD.
  readonly expires: string;
}

export interface GateResult {
  readonly passed: boolean;
  readonly blocking: readonly Advisory[];
  readonly excepted: readonly Advisory[];
  readonly expired: readonly AuditException[];
  readonly unused: readonly AuditException[];
  readonly tooLong: readonly AuditException[];
}

export const MAX_EXCEPTION_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

const addDays = (isoDate: string, days: number): string =>
  new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

const BLOCKING_SEVERITIES: ReadonlySet<Severity> = new Set(["high", "critical"]);

const covers = (exception: AuditException, advisory: Advisory): boolean =>
  exception.id === advisory.id && exception.packageName === advisory.packageName;

// ISO dates (YYYY-MM-DD) compare correctly as strings.
const isActive = (exception: AuditException, today: string): boolean => today <= exception.expires;

export function evaluateAudit(
  advisories: readonly Advisory[],
  exceptions: readonly AuditException[],
  today: string,
): GateResult {
  const serious = advisories.filter((advisory) => BLOCKING_SEVERITIES.has(advisory.severity));
  const latestExpiry = addDays(today, MAX_EXCEPTION_DAYS);
  const tooLong = exceptions.filter((exception) => exception.expires > latestExpiry);
  const active = exceptions.filter(
    (exception) => isActive(exception, today) && !tooLong.includes(exception),
  );
  const isExcepted = (advisory: Advisory): boolean => active.some((e) => covers(e, advisory));

  const blocking = serious.filter((advisory) => !isExcepted(advisory));
  const excepted = serious.filter(isExcepted);
  const expired = exceptions.filter((exception) => !isActive(exception, today));
  const unused = exceptions.filter((exception) => !advisories.some((a) => covers(exception, a)));

  const passed = [blocking, expired, unused, tooLong].every((list) => list.length === 0);
  return { passed, blocking, excepted, expired, unused, tooLong };
}
