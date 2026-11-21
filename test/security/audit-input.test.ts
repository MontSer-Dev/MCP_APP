import { describe, expect, it } from "vitest";
import { parseAuditReport, parseExceptions } from "../../src/security/audit-input.ts";

const validException = {
  id: "GHSA-aaaa-bbbb-cccc",
  packageName: "some-glob",
  reason: "No patched version published yet",
  expires: "2026-12-18",
};

describe("parseExceptions", () => {
  it("returns the exceptions of a valid file", () => {
    expect(parseExceptions({ exceptions: [validException] })).toEqual([validException]);
  });

  it.each([
    ["an impossible date", { expires: "2026-13-40" }],
    ["a non-ISO date", { expires: "18/12/2026" }],
    ["an id that is not a GHSA id", { id: "CVE-2026-0001" }],
    ["an empty reason", { reason: "" }],
    ["a reason longer than 300 characters", { reason: "x".repeat(301) }],
    ["an empty package name", { packageName: "" }],
    ["an unexpected field", { approvedBy: "someone" }],
  ])("rejects an exception with %s", (_case, change) => {
    expect(() => parseExceptions({ exceptions: [{ ...validException, ...change }] })).toThrow();
  });

  it("rejects a file without the exceptions list", () => {
    expect(() => parseExceptions([validException])).toThrow();
  });
});

const viaAdvisory = {
  source: 1,
  name: "some-glob",
  dependency: "some-glob",
  title: "Synthetic ReDoS advisory",
  url: "https://github.com/advisories/GHSA-aaaa-bbbb-cccc",
  severity: "high",
  range: "<=4.0.7",
};

const report = {
  auditReportVersion: 2,
  vulnerabilities: {
    "some-glob": { name: "some-glob", severity: "high", via: [viaAdvisory] },
    "some-tool": { name: "some-tool", severity: "high", via: ["some-glob"] },
  },
  metadata: {},
};

describe("parseAuditReport", () => {
  it("returns one advisory per advisory object, ignoring dependency chains", () => {
    expect(parseAuditReport(report)).toEqual([
      {
        id: "GHSA-aaaa-bbbb-cccc",
        packageName: "some-glob",
        severity: "high",
        title: "Synthetic ReDoS advisory",
      },
    ]);
  });

  it("returns each advisory once even if npm lists it under several packages", () => {
    const repeated = {
      ...report,
      vulnerabilities: {
        ...report.vulnerabilities,
        "some-glob-copy": { name: "some-glob-copy", severity: "high", via: [viaAdvisory] },
      },
    };

    expect(parseAuditReport(repeated)).toHaveLength(1);
  });

  it("returns no advisories for a clean report", () => {
    expect(parseAuditReport({ ...report, vulnerabilities: {} })).toEqual([]);
  });

  it("rejects an npm error report (for example, the registry is unreachable)", () => {
    expect(() => parseAuditReport({ error: { code: "ENOTFOUND", summary: "offline" } })).toThrow();
  });

  it("rejects an advisory with an unknown severity", () => {
    const odd = { ...viaAdvisory, severity: "urgent" };

    expect(() =>
      parseAuditReport({ ...report, vulnerabilities: { x: { name: "x", via: [odd] } } }),
    ).toThrow();
  });

  it("rejects an advisory whose URL has no GHSA id", () => {
    const odd = { ...viaAdvisory, url: "https://example.org/advisory/1" };

    expect(() =>
      parseAuditReport({ ...report, vulnerabilities: { x: { name: "x", via: [odd] } } }),
    ).toThrow();
  });
});
