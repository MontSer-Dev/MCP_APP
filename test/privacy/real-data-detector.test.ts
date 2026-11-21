import { describe, expect, it } from "vitest";
import { findRealDataSuspects } from "../../src/privacy/real-data-detector.js";

// Simulated real-looking values are assembled from pieces so that this file
// does not trigger the repository scan itself.
const join = (...parts: string[]): string => parts.join("");

const kindsIn = (text: string): string[] => findRealDataSuspects(text).map((s) => s.kind);

describe("findRealDataSuspects", () => {
  it.each([
    ["email outside reserved domains", join("maria.lopez", "@", "gmail", ".com"), "email"],
    ["DNI with a valid control letter", join("1234", "5678", "Z"), "dni"],
    ["NIE with a valid control letter", join("X", "123", "4567", "L"), "nie"],
    ["IBAN with a valid checksum", join("ES91", "2100", "0418", "4502", "0005", "1332"), "iban"],
    ["Spanish mobile phone", join("+34 ", "612 ", "345 ", "678"), "phone"],
    ["Spanish phone without prefix", join("612", "345", "678"), "phone"],
    ["card number that passes Luhn", join("4111 ", "1111 ", "1111 ", "1111"), "card"],
  ])("flags a %s", (_name, value, kind) => {
    expect(kindsIn(`Note: ${value} end`)).toContain(kind);
  });

  it.each([
    ["reserved example domain", "ana@example.com"],
    ["reserved .test domain", "tec@empresa.test"],
    ["technician alias", "TEC-0001"],
    ["DNI with a wrong control letter", join("1234", "5678", "A")],
    ["IBAN with a wrong checksum", join("ES00", "2100", "0418", "4502", "0005", "1332")],
    ["card number that fails Luhn", join("4111 ", "1111 ", "1111 ", "1112")],
    ["version number", "2.1.311"],
    ["npm package with version", "@anthropic-ai/claude-code@2.1.311"],
    ["ISO date", "2026-11-16"],
    ["hexadecimal hash", "551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb"],
  ])("accepts synthetic data: %s", (_name, value) => {
    expect(findRealDataSuspects(`Note: ${value} end`)).toEqual([]);
  });

  it("reports the kind and position, never the value itself", () => {
    const text = join("Contact: ", "maria.lopez", "@", "gmail", ".com");
    const [suspect] = findRealDataSuspects(text);

    expect(suspect).toEqual({ kind: "email", index: 9 });
    expect(JSON.stringify(suspect)).not.toContain("gmail");
  });
});
