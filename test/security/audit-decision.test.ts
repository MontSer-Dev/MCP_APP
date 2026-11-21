import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decide } from "../../src/security/audit-decision.ts";
import { parseExceptions } from "../../src/security/audit-input.ts";

const ID = "GHSA-aaaa-bbbb-cccc";

const reportWith = (severity: string) => ({
  auditReportVersion: 2,
  vulnerabilities: {
    "some-glob": {
      name: "some-glob",
      severity,
      via: [
        {
          name: "some-glob",
          title: "Synthetic ReDoS advisory",
          url: `https://github.com/advisories/${ID}`,
          severity,
        },
      ],
    },
  },
});

const exceptionsFile = (expires: string, id = ID) => ({
  exceptions: [{ id, packageName: "some-glob", reason: "No patched version yet", expires }],
});

const TODAY = "2026-11-18";

describe("decide", () => {
  it("passes and reports the advisory as excepted while the exception is valid", () => {
    const decision = decide(reportWith("high"), exceptionsFile("2026-12-18"), TODAY);

    expect(decision.exitCode).toBe(0);
    expect(decision.messages.join("\n")).toMatch(/EXCEPTED .*GHSA-aaaa-bbbb-cccc.*2026-12-18/);
  });

  it("fails and names the advisory and package when nothing covers it", () => {
    const decision = decide(reportWith("critical"), { exceptions: [] }, TODAY);

    expect(decision.exitCode).toBe(1);
    expect(decision.messages.join("\n")).toMatch(/BLOCKED .*GHSA-aaaa-bbbb-cccc.*some-glob/);
  });

  it("fails when the exception has expired", () => {
    const decision = decide(reportWith("high"), exceptionsFile("2026-11-17"), TODAY);

    expect(decision.exitCode).toBe(1);
    expect(decision.messages.join("\n")).toMatch(/EXPIRED .*GHSA-aaaa-bbbb-cccc/);
  });

  it("fails and explains why when an exception lasts more than 30 days", () => {
    const decision = decide(reportWith("high"), exceptionsFile("2026-12-19"), TODAY);

    expect(decision.exitCode).toBe(1);
    expect(decision.messages.join("\n")).toMatch(/TOO LONG .*GHSA-aaaa-bbbb-cccc.*30 days/);
  });

  it("fails when an exception no longer matches any advisory", () => {
    const stale = exceptionsFile("2026-12-18", "GHSA-gone-gone-gone");
    const decision = decide(reportWith("moderate"), stale, TODAY);

    expect(decision.exitCode).toBe(1);
    expect(decision.messages.join("\n")).toMatch(/UNUSED .*GHSA-gone-gone-gone/);
  });

  it("fails closed when its input cannot be read", () => {
    const decision = decide({ error: { code: "ENOTFOUND" } }, { exceptions: [] }, TODAY);

    expect(decision.exitCode).toBe(1);
    expect(decision.messages.join("\n")).toMatch(/could not read/i);
  });
});

describe("the repository exceptions file", () => {
  it("is valid", () => {
    const file = readFileSync(
      new URL("../../.github/audit-exceptions.json", import.meta.url),
      "utf8",
    );

    expect(() => parseExceptions(JSON.parse(file))).not.toThrow();
  });
});
