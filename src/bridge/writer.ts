import { readFile, writeFile, mkdir, cp } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { dirname, join, relative, resolve, isAbsolute } from "node:path";
import type { ProjectConfig } from "./protocol";
import {
  applyPatchToText,
  parseUnifiedDiff,
  type FilePatch,
} from "./patch";
import { validateSshHost } from "./projectRegistry";

const run = promisify(execFile);

export interface ApplyResult {
  ok: boolean;
  files: string[];
  error?: string;
}

export function isInsideRoot(root: string, file: string): boolean {
  const rel = relative(resolve(root), resolve(root, file));
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

export async function applyDiff(
  project: ProjectConfig,
  diff: string,
  sshAllowlist: string[],
  backupDir: string,
): Promise<ApplyResult> {
  const patches = parseUnifiedDiff(diff);
  if (!patches) return { ok: false, files: [], error: "invalid diff" };
  const root = project.ssh ? project.ssh.path : project.root;
  for (const p of patches) {
    if (!isInsideRoot(root, p.file)) {
      return { ok: false, files: [], error: `outside root: ${p.file}` };
    }
  }
  return project.ssh
    ? applyOverSsh(project, patches, sshAllowlist)
    : applyLocal(project.root, patches, backupDir);
}

async function applyLocal(
  root: string,
  patches: FilePatch[],
  backupDir: string,
): Promise<ApplyResult> {
  const written: string[] = [];
  for (const p of patches) {
    const path = join(root, p.file);
    const original = await readFile(path, "utf8").catch(() => null);
    if (original === null) {
      return { ok: false, files: written, error: `missing: ${p.file}` };
    }
    const next = applyPatchToText(original, p.hunks);
    if (next === null) {
      return { ok: false, files: written, error: `mismatch: ${p.file}` };
    }
    await mkdir(backupDir, { recursive: true });
    await cp(path, join(backupDir, p.file.replace(/[\\/]/g, "__")), {
      force: true,
    });
    await writeFile(path, next, "utf8");
    written.push(p.file);
  }
  return { ok: true, files: written };
}

async function applyOverSsh(
  project: ProjectConfig,
  patches: FilePatch[],
  sshAllowlist: string[],
): Promise<ApplyResult> {
  const ssh = project.ssh!;
  if (!validateSshHost(ssh.host, sshAllowlist)) {
    return { ok: false, files: [], error: "ssh host not allowed" };
  }
  const written: string[] = [];
  for (const p of patches) {
    const remote = `${ssh.path}/${p.file}`;
    const { stdout } = await run(
      "ssh",
      ["-o", "BatchMode=yes", ssh.host, "cat", remote],
      { timeout: 15000 },
    );
    const next = applyPatchToText(stdout, p.hunks);
    if (next === null) {
      return { ok: false, files: written, error: `mismatch: ${p.file}` };
    }
    await archiveRemote(ssh.host, remote, next);
    written.push(p.file);
  }
  return { ok: true, files: written };
}

// Rewrites the remote file from a local temp copy, avoiding shell quoting.
async function archiveRemote(host: string, remote: string, content: string) {
  const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const dir = await mkdtemp(join(tmpdir(), "pointedit-"));
  const local = join(dir, "content");
  await writeFile(local, content, "utf8");
  try {
    await run(
      "scp",
      ["-q", "-o", "BatchMode=yes", local, `${host}:${remote}`],
      { timeout: 15000 },
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
