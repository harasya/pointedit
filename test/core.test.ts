import assert from "node:assert/strict";
import test from "node:test";
import { findProject, validateSshHost } from "../src/bridge/projectRegistry";
import { applyPatchToText, parseUnifiedDiff } from "../src/bridge/patch";
import { isInsideRoot } from "../src/bridge/writer";
import { parseReply, buildPrompt, extractOpencodeText, extractHttpText } from "../src/bridge/ai";

const projects = [
  { id: "local", urlPattern: "localhost:3000", root: "/tmp/proj" },
  { id: "ssh", urlPattern: "example.com", root: "/tmp/x", ssh: { host: "srv", path: "/srv/app" } },
];

test("findProject matches host and origin", () => {
  assert.equal(findProject(projects, "http://localhost:3000/")?.id, "local");
  assert.equal(findProject(projects, "https://example.com/a")?.id, "ssh");
  assert.equal(findProject(projects, "not a url"), null);
  assert.equal(findProject(projects, "http://other.com"), null);
});

test("validateSshHost rejects bad host", () => {
  assert.equal(validateSshHost("srv", ["srv"]), true);
  assert.equal(validateSshHost("srv;rm", ["srv;rm"]), false);
  assert.equal(validateSshHost("other", ["srv"]), false);
});

test("parseUnifiedDiff rejects junk", () => {
  assert.equal(parseUnifiedDiff("hello"), null);
  assert.equal(parseUnifiedDiff("+++ b/a.ts\n"), null);
});

test("applyPatchToText applies hunk and rejects mismatch", () => {
  const diff = [
    "--- a/a",
    "+++ b/a",
    "@@ -1,3 +1,3 @@",
    " one",
    "-two",
    "+TWO",
    " three",
  ].join("\n");
  const parsed = parseUnifiedDiff(diff);
  assert.ok(parsed);
  assert.equal(applyPatchToText("one\ntwo\nthree", parsed[0].hunks), "one\nTWO\nthree");
  assert.equal(applyPatchToText("one\nnope\nthree", parsed[0].hunks), null);
});

test("isInsideRoot blocks traversal", () => {
  assert.equal(isInsideRoot("/tmp/proj", "src/a.ts"), true);
  assert.equal(isInsideRoot("/tmp/proj", "../etc/passwd"), false);
  assert.equal(isInsideRoot("/tmp/proj", "/etc/passwd"), false);
  assert.equal(isInsideRoot("/tmp/proj", ""), false);
});

test("parseReply extracts diff fence", () => {
  const res = parseReply("ok\n```diff\n--- a/a\n+++ b/a\n@@ -1 +1 @@\n-x\n+y\n```\n");
  assert.equal(res.kind, "patch");
  assert.equal(parseReply("just text").kind, "text");
});

test("buildPrompt includes mode and delimiter", () => {
  const p = buildPrompt(
    {
      sectionId: "1", selector: ".a", classes: ["a"], text: "hi",
      htmlSnippet: "<div/>", prompt: "make blue", projectId: "local",
      mode: "explain",
    },
    ["src/a.ts"],
  );
  assert.match(p, /Mode: explain/);
  assert.match(p, /src\/a\.ts/);
  assert.match(p, /Explain only/);
});

test("extractOpencodeText reads JSONL text parts", () => {
  const out = [
    '{"type":"step_start","part":{"type":"step-start"}}',
    '{"type":"text","part":{"type":"text","text":"```diff\\n--- a/a\\n+++ b/a\\n@@ -1 +1 @@\\n-x\\n+y\\n```"}}',
    '{"type":"step_finish","part":{"type":"step-finish"}}',
  ].join("\n");
  const text = extractOpencodeText(out);
  assert.equal(parseReply(text).kind, "patch");
});

test("extractOpencodeText falls back to raw output", () => {
  assert.equal(extractOpencodeText("plain text"), "plain text");
});

test("extractHttpText parses JSON completion", () => {
  const raw = JSON.stringify({ choices: [{ message: { content: "hello" } }] });
  assert.equal(extractHttpText(raw, "application/json"), "hello");
});

test("extractHttpText joins SSE chunks and ignores [DONE]", () => {
  const raw = [
    'data: {"choices":[{"delta":{"content":"```diff\\n"}}]}',
    'data: {"choices":[{"delta":{"content":"--- a\\n+++ b\\n"}}]}',
    "data: [DONE]",
  ].join("\n");
  assert.equal(
    extractHttpText(raw, "text/event-stream"),
    "```diff\n--- a\n+++ b",
  );
});

test("extractHttpText falls back to raw body", () => {
  assert.equal(extractHttpText("not json", "text/plain"), "not json");
});
