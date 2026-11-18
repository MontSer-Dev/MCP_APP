import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findSuspectsInFile } from "./real-data-detector.js";

const join = (...parts: string[]): string => parts.join("");

function trackedTextFiles(): { path: string; content: string }[] {
  const listing = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" });
  return listing
    .split("\0")
    .filter((path) => path !== "")
    .map((path) => ({ path, content: readFileSync(path, "utf8") }))
    .filter(({ content }) => !content.includes("\0"));
}

describe("findSuspectsInFile", () => {
  it("reports path, line and kind for each suspect, without the value", () => {
    const content = join("first line\n", "call ", "612 345", " 678", " today\n");

    expect(findSuspectsInFile("notes.md", content)).toEqual([
      { path: "notes.md", line: 2, kind: "phone" },
    ]);
  });

  it("returns nothing for a file with only synthetic data", () => {
    expect(findSuspectsInFile("notes.md", "TEC-0001 ana@example.com\n")).toEqual([]);
  });
});

describe("repository synthetic-data check", () => {
  it("finds no real-looking personal data in tracked files", () => {
    const suspects = trackedTextFiles().flatMap(({ path, content }) =>
      findSuspectsInFile(path, content),
    );

    expect(suspects).toEqual([]);
  });
});
