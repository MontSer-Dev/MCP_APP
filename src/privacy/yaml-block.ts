// Minimal, text-based reader for block-style YAML, used by configuration tests so that no YAML
// parser dependency is needed. It follows a path of keys (each one a direct child of the
// previous) and returns the direct entries under the last key, trimmed. Comment and blank lines
// are ignored, so a column-0 comment never ends a block early.

interface Line {
  readonly indent: number;
  readonly text: string;
}

const meaningfulLines = (content: string): Line[] =>
  content
    .split("\n")
    .map((raw) => ({ indent: raw.length - raw.trimStart().length, text: raw.trim() }))
    .filter(({ text }) => text !== "" && !text.startsWith("#"));

// Lines that belong to the block opened by lines[start], i.e. until the next line at the same
// or lower indentation.
function blockAfter(lines: readonly Line[], start: number): Line[] {
  const header = lines[start];
  if (header === undefined) return [];
  const end = lines.findIndex((line, i) => i > start && line.indent <= header.indent);
  return lines.slice(start + 1, end === -1 ? undefined : end);
}

const directChildren = (lines: readonly Line[]): Line[] => {
  const first = lines[0];
  return first === undefined ? [] : lines.filter((line) => line.indent === first.indent);
};

export function yamlEntries(content: string, path: readonly string[]): string[] {
  let block = meaningfulLines(content);
  for (const key of path) {
    const level = directChildren(block)[0]?.indent;
    const start = block.findIndex((line) => line.indent === level && line.text === key);
    if (start === -1) return [];
    block = blockAfter(block, start);
  }
  return directChildren(block).map((line) => line.text);
}
