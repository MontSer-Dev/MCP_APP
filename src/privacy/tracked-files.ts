import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface TextFile {
  readonly path: string;
  readonly content: string;
}

// Reads the given repository paths as text. Entries that are not regular files in the working
// tree (deleted, directories such as submodules, symlinks) and binary files are skipped, so a
// local working-tree state never turns the privacy scan into an I/O error.
export function readTextFiles(root: string, paths: readonly string[]): TextFile[] {
  return paths.flatMap((path) => {
    const fullPath = join(root, path);
    const stats = lstatSync(fullPath, { throwIfNoEntry: false });
    if (!stats?.isFile()) return [];
    const content = readFileSync(fullPath, "utf8");
    return content.includes("\0") ? [] : [{ path, content }];
  });
}
