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
  const normalized = diff.replace(/\r\n/g, "\n").replace(/\n$/, "");
  for (const rawLine of normalized.split("\n")) {
    const raw = rawLine;
    if (raw.startsWith("--- ") || raw.startsWith("+++ ")) {
      if (raw.startsWith("+++ ")) {
        const file = raw
          .slice(4)
          .split("\t")[0]
          .replace(/^\s*b\//, "")
          .trim();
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
    if (hunk && raw === "") {
      hunk.lines.push(" ");
      continue;
    }
    if (hunk && /^[ +\-\\]/.test(raw)) hunk.lines.push(raw);
  }
  if (out.length === 0 || out.some((p) => p.hunks.length === 0)) return null;
  return out;
}

function matchesAt(
  lines: string[],
  start: number,
  hunk: Hunk,
  loose = false,
): boolean {
  let idx = start;
  for (const line of hunk.lines) {
    const op = line[0];
    if (op === "\\" || op === "+") continue;
    if (idx >= lines.length) return false;
    const a = loose ? lines[idx].trim() : lines[idx].trimEnd();
    const b = loose ? line.slice(1).trim() : line.slice(1).trimEnd();
    if (a !== b) return false;
    idx++;
  }
  return true;
}

function findUniqueMatch(
  lines: string[],
  cursor: number,
  hunk: Hunk,
  loose: boolean,
): number {
  const hits: number[] = [];
  for (let i = cursor; i <= lines.length; i++) {
    if (matchesAt(lines, i, hunk, loose)) hits.push(i);
    if (hits.length > 1) return -1;
  }
  return hits.length === 1 ? hits[0] : -1;
}

function findHunkStart(
  lines: string[],
  cursor: number,
  preferred: number,
  hunk: Hunk,
): { start: number; loose: boolean } {
  if (
    preferred >= cursor &&
    preferred <= lines.length &&
    matchesAt(lines, preferred, hunk, false)
  ) {
    return { start: preferred, loose: false };
  }
  const hasContext = hunk.lines.some((l) => l[0] === " " || l[0] === "-");
  if (!hasContext) return { start: -1, loose: false };
  const exact = findUniqueMatch(lines, cursor, hunk, false);
  if (exact >= 0) return { start: exact, loose: false };
  const hasNonEmpty = hunk.lines.some(
    (l) => (l[0] === " " || l[0] === "-") && l.slice(1).trim().length > 0,
  );
  if (!hasNonEmpty) return { start: -1, loose: false };
  const loose = findUniqueMatch(lines, cursor, hunk, true);
  return { start: loose, loose: loose >= 0 };
}

export function applyPatchToText(
  original: string,
  hunks: Hunk[],
): string | null {
  const lines = original.replace(/\r\n/g, "\n").split("\n");
  const result: string[] = [];
  let cursor = 0;
  for (const hunk of hunks) {
    const { start, loose } = findHunkStart(lines, cursor, hunk.oldStart - 1, hunk);
    if (start < cursor || start > lines.length) return null;
    result.push(...lines.slice(cursor, start));
    cursor = start;
    for (const line of hunk.lines) {
      const op = line[0];
      const content = line.slice(1);
      if (op === "\\") continue;
      if (op === "-") {
        const a = loose ? lines[cursor].trim() : lines[cursor].trimEnd();
        const b = loose ? content.trim() : content.trimEnd();
        if (a !== b) return null;
        cursor++;
      } else if (op === "+") {
        result.push(content);
      } else if (op === " ") {
        const a = loose ? lines[cursor].trim() : lines[cursor].trimEnd();
        const b = loose ? content.trim() : content.trimEnd();
        if (a !== b) return null;
        result.push(lines[cursor]);
        cursor++;
      }
    }
  }
  result.push(...lines.slice(cursor));
  return result.join("\n");
}
