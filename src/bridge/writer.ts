import { readFile, writeFile, mkdir, cp, mkdtemp, rm } from "node:fs/promises";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import { join, relative, resolve, isAbsolute } from "node:path";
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
  if (project.ssh) {
    if (!validateSshHost(project.ssh.host, sshAllowlist)) {
      return { ok: false, files: [], error: "ssh host not allowed" };
    }
    return applyOverSsh(project.ssh, patches);
  }
  return applyLocal(project.root, patches, backupDir);
}

// Validates and patches every file before writing any, so a mismatch in a
// later file leaves earlier files untouched.
async function applyLocal(
  root: string,
  patches: FilePatch[],
  backupDir: string,
): Promise<ApplyResult> {
  const staged: Array<{ path: string; file: string; next: string }> = [];
  for (const p of patches) {
    const path = join(root, p.file);
    const original = await readFile(path, "utf8").catch(() => null);
    if (original === null) {
      return { ok: false, files: [], error: `missing: ${p.file}` };
    }
    const next = applyPatchToText(original, p.hunks);
    if (next === null) {
      return { ok: false, files: [], error: `mismatch: ${p.file}` };
    }
    staged.push({ path, file: p.file, next });
  }
  const written: string[] = [];
  for (const item of staged) {
    await mkdir(backupDir, { recursive: true });
    await cp(item.path, join(backupDir, item.file.replace(/[\\/]/g, "__")), {
      force: true,
    });
    await writeFile(item.path, item.next, "utf8");
    written.push(item.file);
  }
  return { ok: true, files: written };
}

// Remote targets are upload-only; no remote backup is kept.
async function applyOverSsh(
  ssh: { host: string; path: string },
  patches: FilePatch[],
): Promise<ApplyResult> {
  const staged: Array<{ remote: string; file: string; next: string }> = [];
  for (const p of patches) {
    const remote = `${ssh.path}/${p.file}`;
    const { stdout } = await run(
      "ssh",
      ["-o", "BatchMode=yes", ssh.host, "cat", remote],
      { timeout: 15000, maxBuffer: 16 * 1024 * 1024 },
    );
    const next = applyPatchToText(stdout, p.hunks);
    if (next === null) {
      return { ok: false, files: [], error: `mismatch: ${p.file}` };
    }
    staged.push({ remote, file: p.file, next });
  }
  const written: string[] = [];
  for (const item of staged) {
    await uploadRemote(ssh.host, item.remote, item.next);
    written.push(item.file);
  }
  return { ok: true, files: written };
}

// Uploads via a local temp copy, avoiding shell quoting of remote paths.
async function uploadRemote(host: string, remote: string, content: string) {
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
