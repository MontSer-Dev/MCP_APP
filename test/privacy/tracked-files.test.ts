import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readTextFiles } from "../../src/privacy/tracked-files.js";

describe("readTextFiles", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "tracked-files-"));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("returns path and content of regular text files", () => {
    writeFileSync(join(root, "notes.md"), "TEC-0001\n");

    expect(readTextFiles(root, ["notes.md"])).toEqual([
      { path: "notes.md", content: "TEC-0001\n" },
    ]);
  });

  it("skips entries that are not readable regular files instead of throwing", () => {
    writeFileSync(join(root, "kept.md"), "ok\n");
    mkdirSync(join(root, "submodule"));
    symlinkSync(join(root, "missing-target"), join(root, "dangling-link"));

    const paths = ["deleted.md", "submodule", "dangling-link", "kept.md"];

    expect(readTextFiles(root, paths).map((file) => file.path)).toEqual(["kept.md"]);
  });

  it("skips binary files", () => {
    writeFileSync(join(root, "image.bin"), Buffer.from([0x89, 0x00, 0x01]));

    expect(readTextFiles(root, ["image.bin"])).toEqual([]);
  });
});
