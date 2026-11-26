import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { findSuspectsInFile } from "../../src/privacy/real-data-detector.js";
import { readTextFiles, type TextFile } from "../../src/privacy/tracked-files.js";

const join = (...parts: string[]): string => parts.join("");

function trackedTextFiles(): TextFile[] {
  const listing = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" });
  const paths = listing.split("\0").filter((path) => path !== "");
  return readTextFiles(process.cwd(), paths);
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

// Timeout raised for this one test (owner decision, Part 11): it reads every tracked text file and takes about
// 3.8 s alone but 5.8 to 7.5 s when other test files or agents run at the same time, above Vitest's default 5 s.
// The assertion is unchanged.
const SCAN_TIMEOUT_MS = 30_000;

describe("repository synthetic-data check", () => {
  it(
    "finds no real-looking personal data in tracked files",
    () => {
      const suspects = trackedTextFiles().flatMap(({ path, content }) =>
        findSuspectsInFile(path, content),
      );

      expect(suspects).toEqual([]);
    },
    SCAN_TIMEOUT_MS,
  );
});
