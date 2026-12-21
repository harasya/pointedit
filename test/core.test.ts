import assert from "node:assert/strict";
import test from "node:test";
import { findProject, validateSshHost } from "../src/bridge/projectRegistry";
import { applyPatchToText, parseUnifiedDiff } from "../src/bridge/patch";
import { isInsideRoot } from "../src/bridge/writer";
import { parseClientMessage } from "../src/bridge/protocol";
import {
  parseReply,
  buildPrompt,
  extractOpencodeText,
  extractHttpText,
  extractAgyText,
  resolveBackend,
} from "../src/bridge/ai";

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
  assert.equal(applyPatchToText("a\nb\none\ntwo\nthree", parsed[0].hunks), "a\nb\none\nTWO\nthree");
  assert.equal(applyPatchToText("x\none\ntwo\nthree\none\ntwo\nthree", parsed[0].hunks), null);
  assert.equal(applyPatchToText("one\nnope\nthree", parsed[0].hunks), null);
});

test("parseUnifiedDiff ignores trailing newline from diff fence", () => {
  const diff =
    ["--- a/a", "+++ b/a", "@@ -1,2 +1,2 @@", " one", "-two", "+TWO"].join("\n") +
    "\n";
  const parsed = parseUnifiedDiff(diff);
  assert.ok(parsed);
  assert.equal(parsed[0].hunks[0].lines.length, 3);
  assert.equal(applyPatchToText("one\ntwo\n", parsed[0].hunks), "one\nTWO\n");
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

test("parseReply ignore diff fence in explain mode", () => {
  const raw = "text\n```diff\n--- a/a\n+++ b/a\n@@ -1 +1 @@\n-x\n+y\n```\n";
  const res = parseReply(raw, "explain");
  assert.equal(res.kind, "text");
  if (res.kind === "text") assert.match(res.text, /```diff/);
  assert.equal(parseReply(raw, "edit").kind, "patch");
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

test("parseClientMessage accepts sections:list and rejects bad entries", () => {
  const section = {
    id: "1",
    selector: "section.hero",
    classes: ["hero"],
    tag: "section",
    text: "Hi",
    rect: { x: 0, y: 0, width: 10, height: 10 },
    htmlSnippet: "<section/>",
  };
  const ok = parseClientMessage(
    JSON.stringify({ type: "sections:list", url: "http://x/", sections: [section] }),
  );
  assert.equal(ok?.type, "sections:list");
  assert.equal(
    parseClientMessage(
      JSON.stringify({ type: "sections:list", url: "http://x/", sections: [{}] }),
    ),
    null,
  );
});

test("parseClientMessage validates config save", () => {
  const config = {
    projects: [{ id: "p", urlPattern: "localhost:3000", root: "/tmp/p" }],
    sshAllowlist: ["srv"],
    ai: {
      backend: "http", baseUrl: "https://api.test/v1", model: "m",
      command: "", apiKey: "sk-x",
    },
  };
  const ok = parseClientMessage(
    JSON.stringify({ type: "config:save", config }),
  );
  assert.equal(ok?.type, "config:save");
  assert.equal(
    parseClientMessage(JSON.stringify({ type: "config:get" }))?.type,
    "config:get",
  );
  assert.equal(
    parseClientMessage(
      JSON.stringify({ type: "config:save", config: { ...config, ai: { ...config.ai, backend: "evil" } } }),
    ),
    null,
  );
  assert.equal(
    parseClientMessage(
      JSON.stringify({ type: "config:save", config: { ...config, projects: [{}] } }),
    ),
    null,
  );
});

test("resolveBackend respects explicit backend and auto fallback", () => {
  assert.equal(resolveBackend({ backend: "antigravity" }), "antigravity");
  assert.equal(resolveBackend({ backend: "custom" }), "custom");
  assert.equal(resolveBackend({ apiKey: "sk-test" }), "http");
  const saved = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  try {
    assert.equal(resolveBackend({}), "opencode");
  } finally {
    if (saved !== undefined) process.env.OPENAI_API_KEY = saved;
  }
});

test("extractAgyText reads json response and falls back to raw", () => {
  assert.equal(extractAgyText('{"response":"hi"}'), "hi");
  assert.equal(extractAgyText("plain"), "plain");
});
