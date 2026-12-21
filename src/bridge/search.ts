import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { ProjectConfig } from "./protocol";
import { validateSshHost } from "./projectRegistry";

const run = promisify(execFile);
const MAX_CANDIDATES = 20;
const IGNORED_DIRS = ["node_modules", ".git", "dist", "build"];
const IGNORED_FILES = /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock)$/;

export async function findCandidateFiles(
  project: ProjectConfig,
  tokens: string[],
  sshAllowlist: string[],
): Promise<string[]> {
  const terms = tokens.filter((t) => t.length >= 3).slice(0, 6);
  if (terms.length === 0) return [];
  const args: string[] = [];
  for (const term of terms) args.push("-e", escapeRegex(term));
  args.push("--files-with-matches", "--max-count", "1");
  for (const dir of IGNORED_DIRS) args.push("--glob", `!${dir}/**`);
  try {
    if (project.ssh) {
      if (!validateSshHost(project.ssh.host, sshAllowlist)) return [];
      const { stdout } = await run(
        "ssh",
        [
          "-o", "BatchMode=yes",
          project.ssh.host,
          "rg", ...args, project.ssh.path,
        ],
        { timeout: 15000 },
      );
      return parseLines(stdout, project.ssh.path.length + 1);
    }
    const { stdout } = await run(
      "rg",
      [...args, project.root],
      { timeout: 15000 },
    );
    return parseLines(stdout, project.root.length + 1);
  } catch {
    return [];
  }
}

function parseLines(stdout: string, strip: number): string[] {
  return stdout
    .split("\n")
    .filter(Boolean)
    .map((line) => line.slice(strip))
    .filter((file) => !IGNORED_FILES.test(file))
    .slice(0, MAX_CANDIDATES);
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
