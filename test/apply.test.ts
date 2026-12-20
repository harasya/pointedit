import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyDiff, isInsideRoot } from "../src/bridge/writer";
import { findCandidateFiles } from "../src/bridge/search";

const project = (root: string) => ({ id: "p", urlPattern: "localhost", root });

test("applyDiff writes file, keeps backup, rejects mismatch and outside root", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pe-apply-"));
  const root = join(dir, "proj");
  const backup = join(dir, "backup");
  await mkdir(join(root, "src"), { recursive: true });
  await writeFile(join(root, "src", "hero.jsx"), "a\nb\nc\n");
  const diff = "--- a/src/hero.jsx\n+++ b/src/hero.jsx\n@@ -1,3 +1,3 @@\n a\n-b\n+B\n c\n";
  const res = await applyDiff(project(root), diff, [], backup);
  assert.equal(res.ok, true);
  assert.deepEqual(res.files, ["src/hero.jsx"]);
  assert.equal(await readFile(join(root, "src", "hero.jsx"), "utf8"), "a\nB\nc\n");
  const backups = await readdir(backup);
  assert.deepEqual(backups, ["src__hero.jsx"]);
  assert.equal(await readFile(join(backup, "src__hero.jsx"), "utf8"), "a\nb\nc\n");

  const mismatch = await applyDiff(project(root), diff, [], backup);
  assert.equal(mismatch.ok, false);
  assert.match(mismatch.error ?? "", /mismatch/);

  const escape = "--- a/../evil.txt\n+++ b/../evil.txt\n@@ -1 +1 @@\n-x\n+y\n";
  const bad = await applyDiff(project(root), escape, [], backup);
  assert.equal(bad.ok, false);
  assert.match(bad.error ?? "", /outside root/);

  const missing = "--- a/src/nope.jsx\n+++ b/src/nope.jsx\n@@ -1 +1 @@\n-x\n+y\n";
  const miss = await applyDiff(project(root), missing, [], backup);
  assert.equal(miss.ok, false);
  assert.match(miss.error ?? "", /missing/);

  assert.equal(isInsideRoot(root, "src/hero.jsx"), true);
  await rm(dir, { recursive: true, force: true });
});

test("findCandidateFiles local finds file by class token; empty tokens skip search", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pe-search-"));
  await mkdir(join(dir, "src"), { recursive: true });
  await writeFile(join(dir, "src", "Hero.tsx"), "export const Hero = () => <div className=\"hero-section\"/>\n");
  const found = await findCandidateFiles(project(dir), ["hero-section", "ab"], []);
  assert.deepEqual(found, ["src/Hero.tsx"]);
  assert.deepEqual(await findCandidateFiles(project(dir), ["ab"], []), []);
  await rm(dir, { recursive: true, force: true });
});
