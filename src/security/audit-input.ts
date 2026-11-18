// Turns untrusted JSON (the exceptions file and `npm audit --json` output) into validated data for
// the audit gate. Anything malformed throws, so the gate fails closed instead of passing.
import { z } from "zod";
import { type Advisory, type AuditException, SEVERITIES } from "./audit-gate.ts";

const GHSA_ID = /^GHSA(?:-[a-z0-9]{4}){3}$/;
const GHSA_AT_URL_END = /\/(GHSA(?:-[a-z0-9]{4}){3})$/;

const ExceptionsFileSchema = z.strictObject({
  exceptions: z.array(
    z.strictObject({
      id: z.string().regex(GHSA_ID),
      // 214 characters is the npm limit for package names.
      packageName: z.string().min(1).max(214),
      reason: z.string().min(1).max(300),
      expires: z.iso.date(),
    }),
  ),
});

// Only the fields the gate needs; npm adds more (cvss, cwe, range...) that are ignored.
const ViaAdvisorySchema = z.object({
  name: z.string().min(1),
  title: z.string(),
  url: z.string(),
  severity: z.enum(SEVERITIES),
});

// A string in "via" is a dependency chain (the package depends on a vulnerable one), not an advisory.
const AuditReportSchema = z.object({
  vulnerabilities: z.record(
    z.string(),
    z.object({ via: z.array(z.union([z.string(), ViaAdvisorySchema])) }),
  ),
});

export function parseExceptions(json: unknown): AuditException[] {
  return ExceptionsFileSchema.parse(json).exceptions;
}

function toAdvisory(via: z.infer<typeof ViaAdvisorySchema>): Advisory {
  const id = GHSA_AT_URL_END.exec(via.url)?.[1];
  if (id === undefined) throw new Error("npm audit advisory without a GHSA id in its URL");
  return { id, packageName: via.name, severity: via.severity, title: via.title };
}

export function parseAuditReport(json: unknown): Advisory[] {
  const { vulnerabilities } = AuditReportSchema.parse(json);
  const unique = new Map<string, Advisory>();
  for (const entry of Object.values(vulnerabilities)) {
    for (const via of entry.via) {
      if (typeof via === "string") continue;
      const advisory = toAdvisory(via);
      unique.set(`${advisory.id} ${advisory.packageName}`, advisory);
    }
  }
  return [...unique.values()];
}
