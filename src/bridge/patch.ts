export interface FilePatch {
  file: string;
  hunks: Hunk[];
}

export interface Hunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: string[];
}

export function parseUnifiedDiff(diff: string): FilePatch[] | null {
  const out: FilePatch[] = [];
  let current: FilePatch | null = null;
  let hunk: Hunk | null = null;
  for (const raw of diff.split("\n")) {
    if (raw.startsWith("--- ") || raw.startsWith("+++ ")) {
      if (raw.startsWith("+++ ")) {
        const file = raw.slice(4).replace(/^\s*b\//, "").trim();
        if (!file || file === "/dev/null") return null;
        current = { file, hunks: [] };
        out.push(current);
        hunk = null;
      }
      continue;
    }
    const m = raw.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (m) {
      if (!current) return null;
      hunk = {
        oldStart: Number(m[1]),
        oldLines: Number(m[2] ?? 1),
        newStart: Number(m[3]),
        newLines: Number(m[4] ?? 1),
        lines: [],
      };
      current.hunks.push(hunk);
      continue;
    }
    if (hunk && /^[ +\-\\]/.test(raw)) hunk.lines.push(raw);
  }
  if (out.length === 0 || out.some((p) => p.hunks.length === 0)) return null;
  return out;
}

export function applyPatchToText(
  original: string,
  hunks: Hunk[],
): string | null {
  const lines = original.split("\n");
  const result: string[] = [];
  let cursor = 0;
  for (const hunk of hunks) {
    const start = hunk.oldStart - 1;
    if (start < cursor || start > lines.length) return null;
    result.push(...lines.slice(cursor, start));
    cursor = start;
    for (const line of hunk.lines) {
      const op = line[0];
      const content = line.slice(1);
      if (op === "\\") continue;
      if (op === "-") {
        if (lines[cursor] !== content) return null;
        cursor++;
      } else if (op === "+") {
        result.push(content);
      } else if (op === " ") {
        if (lines[cursor] !== content) return null;
        result.push(content);
        cursor++;
      }
    }
  }
  result.push(...lines.slice(cursor));
  return result.join("\n");
}
