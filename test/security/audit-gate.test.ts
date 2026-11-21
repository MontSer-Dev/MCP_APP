import { describe, expect, it } from "vitest";
import {
  type Advisory,
  type AuditException,
  evaluateAudit,
} from "../../src/security/audit-gate.ts";

const advisory = (overrides: Partial<Advisory> = {}): Advisory => ({
  id: "GHSA-aaaa-bbbb-cccc",
  packageName: "some-glob",
  severity: "high",
  title: "Synthetic ReDoS advisory",
  ...overrides,
});

const exception = (overrides: Partial<AuditException> = {}): AuditException => ({
  id: "GHSA-aaaa-bbbb-cccc",
  packageName: "some-glob",
  reason: "No patched version published yet",
  expires: "2026-12-18",
  ...overrides,
});

const TODAY = "2026-11-18";

describe("evaluateAudit", () => {
  it("blocks a high advisory without an exception", () => {
    const result = evaluateAudit([advisory()], [], TODAY);

    expect(result.passed).toBe(false);
    expect(result.blocking).toEqual([advisory()]);
  });

  it("blocks a critical advisory without an exception", () => {
    const critical = advisory({ severity: "critical" });

    expect(evaluateAudit([critical], [], TODAY)).toMatchObject({
      passed: false,
      blocking: [critical],
    });
  });

  it("does not block moderate, low or info advisories", () => {
    const minor = (["moderate", "low", "info"] as const).map((severity, i) =>
      advisory({ id: `GHSA-minor-${String(i)}`, severity }),
    );

    expect(evaluateAudit(minor, [], TODAY)).toMatchObject({ passed: true, blocking: [] });
  });

  it("lets through a high advisory covered by a valid exception, up to its last day", () => {
    const result = evaluateAudit([advisory()], [exception({ expires: TODAY })], TODAY);

    expect(result).toMatchObject({ passed: true, blocking: [], excepted: [advisory()] });
  });

  it("blocks when the exception has expired", () => {
    const old = exception({ expires: "2026-11-17" });
    const result = evaluateAudit([advisory()], [old], TODAY);

    expect(result).toMatchObject({ passed: false, blocking: [advisory()], expired: [old] });
  });

  it("blocks an exception that expires more than 30 days after today", () => {
    const tooLong = exception({ expires: "2026-12-19" });
    const result = evaluateAudit([advisory()], [tooLong], TODAY);

    expect(result).toMatchObject({ passed: false, blocking: [advisory()], tooLong: [tooLong] });
  });

  it("accepts an exception that expires exactly 30 days after today", () => {
    const result = evaluateAudit([advisory()], [exception({ expires: "2026-12-18" })], TODAY);

    expect(result).toMatchObject({ passed: true, tooLong: [] });
  });

  it("does not apply an exception to another package with the same advisory id", () => {
    const other = advisory({ packageName: "other-glob" });
    const result = evaluateAudit([advisory(), other], [exception()], TODAY);

    expect(result).toMatchObject({ passed: false, blocking: [other], excepted: [advisory()] });
  });

  it("blocks when an exception no longer matches any advisory", () => {
    const stale = exception({ id: "GHSA-gone-gone-gone" });
    const result = evaluateAudit([], [stale], TODAY);

    expect(result).toMatchObject({ passed: false, unused: [stale] });
  });
});
