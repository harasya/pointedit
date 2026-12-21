import assert from "node:assert/strict";
import test from "node:test";
import { parseClientMessage, parseChatRequest } from "../src/bridge/protocol";
import { findProject, resolveProject } from "../src/bridge/projectRegistry";
import { startBridge } from "../src/bridge/host";
import { checkLocalUrl } from "../src/bridge/preview";

test("parseClientMessage rejects malformed chat payload", () => {
  const bad = JSON.stringify({
    type: "chat:send",
    request: { prompt: "x", classes: "not-array" },
  });
  assert.equal(parseClientMessage(bad), null);
  assert.equal(parseChatRequest({ prompt: 1 }), null);
  const ok = JSON.stringify({
    type: "chat:send",
    request: {
      sectionId: "1", selector: ".a", classes: ["a"], text: "t",
      htmlSnippet: "<div/>", prompt: "p", projectId: "url", mode: "edit",
    },
  });
  assert.equal(parseClientMessage(ok)?.type, "chat:send");
});

test("findProject does not prefix-match hostile hosts or paths", () => {
  const cfg = [{ id: "p", urlPattern: "localhost", root: "/tmp/p" }];
  assert.equal(findProject(cfg, "http://localhost.evil.com/"), null);
  assert.equal(findProject(cfg, "http://localhost:3000/")?.id, "p");
  const origin = [{
    id: "o", urlPattern: "https://app.test/sub", root: "/tmp/o",
  }];
  assert.equal(findProject(origin, "https://app.test/sub.evil/"), null);
  assert.equal(findProject(origin, "https://app.test/sub/x")?.id, "o");
  assert.equal(
    resolveProject([{ id: "u", urlPattern: "x", root: "/r" }], "https://x.test/"),
    null,
  );
});

test("checkLocalUrl allows only loopback hosts", () => {
  assert.equal(checkLocalUrl("http://localhost:3000/x").host, "localhost:3000");
  assert.equal(checkLocalUrl("http://127.0.0.1:3000/").hostname, "127.0.0.1");
  assert.equal(checkLocalUrl("http://[::1]:3000/").hostname, "[::1]");
  assert.equal(checkLocalUrl("https://localhost/").protocol, "https:");
  assert.throws(() => checkLocalUrl("http://localhost.evil.com/"), /only localhost/);
  assert.throws(() => checkLocalUrl("http://127.0.0.2/"), /only localhost/);
  assert.throws(() => checkLocalUrl("http://localhost./"), /only localhost/);
  assert.throws(() => checkLocalUrl("file:///etc/passwd"), /only http/);
  assert.throws(() => checkLocalUrl("not a url"), /invalid url/);
  const mapped = [{ id: "m", urlPattern: "https://dev-studio.mesra.tech", root: "/tmp/m" }];
  assert.equal(
    checkLocalUrl("https://dev-studio.mesra.tech/app", mapped).hostname,
    "dev-studio.mesra.tech",
  );
  assert.throws(
    () => checkLocalUrl("https://evil.com/", mapped),
    /only localhost/,
  );
});

test("bridge rejects unknown proposal ids over websocket", async () => {
  const bridge = await startBridge({
    projects: [], sshAllowlist: [], backupDir: "/tmp/pe-none",
  });
  try {
    const ws = new WebSocket(
      `ws://127.0.0.1:${bridge.port}/?token=${bridge.token}`,
    );
    await new Promise<void>((res) => { ws.onopen = () => res(); });
    const errorFrame = new Promise<string>((res) => {
      ws.onmessage = (ev) => {
        const text = String(ev.data);
        if (text.includes('"error"')) res(text);
      };
    });
    ws.send(JSON.stringify({
      type: "patch:apply",
      request: { proposalId: "nope", projectId: "x" },
    }));
    assert.match(await errorFrame, /unknown proposal/);
    ws.close();
  } finally {
    await bridge.close();
  }
});


test("bridge config get/save roundtrip updates projects", async () => {
  const projects = [{ id: "p", urlPattern: "localhost", root: "/tmp/p" }];
  let saved: unknown = null;
  const bridge = await startBridge({
    projects,
    sshAllowlist: [],
    backupDir: "/tmp/pe-none",
    getConfig: () => ({
      projects,
      sshAllowlist: [],
      ai: {
        backend: "auto", baseUrl: "", model: "", command: "",
        hasApiKey: false,
      },
    }),
    saveConfig: (next) => {
      saved = next;
      return {
        projects: next.projects,
        sshAllowlist: next.sshAllowlist,
        ai: {
          backend: next.ai.backend,
          baseUrl: next.ai.baseUrl,
          model: next.ai.model,
          command: next.ai.command,
          hasApiKey: Boolean(next.ai.apiKey),
        },
      };
    },
  });
  try {
    const ws = new WebSocket(
      `ws://127.0.0.1:${bridge.port}/?token=${bridge.token}`,
    );
    const frames: Array<Record<string, unknown>> = [];
    ws.onmessage = (ev) => frames.push(JSON.parse(String(ev.data)));
    await new Promise<void>((res) => { ws.onopen = () => res(); });
    const waitFrame = async (type: string) => {
      for (let i = 0; i < 100; i++) {
        const found = frames.find((f) => f.type === type);
        if (found) return found;
        await new Promise((res) => setTimeout(res, 10));
      }
      throw new Error(`no ${type} frame`);
    };
    ws.send(JSON.stringify({ type: "config:get" }));
    const got = await waitFrame("config:data");
    assert.equal(
      (got.config as { projects: Array<{ id: string }> }).projects[0].id,
      "p",
    );
    frames.length = 0;
    ws.send(JSON.stringify({
      type: "config:save",
      config: {
        projects: [{ id: "n", urlPattern: "localhost:3000", root: "/tmp/n" }],
        sshAllowlist: [],
        ai: { backend: "http", baseUrl: "", model: "", command: "", apiKey: "k" },
      },
    }));
    const data = await waitFrame("config:data");
    assert.equal(
      (data.config as { ai: { hasApiKey: boolean } }).ai.hasApiKey,
      true,
    );
    assert.equal(projects[0].id, "n");
    assert.equal(
      (saved as { ai: { apiKey: string } }).ai.apiKey,
      "k",
    );
    ws.close();
  } finally {
    await bridge.close();
  }
});

test("bridge handshake exposes token only to chrome-extension origin", async () => {
  const bridge = await startBridge({
    projects: [], sshAllowlist: [], backupDir: "/tmp/pe-none",
  });
  try {
    const url = `http://127.0.0.1:${bridge.port}/handshake`;
    const denied = await fetch(url, { headers: { Origin: "http://evil.test" } });
    assert.equal(denied.status, 403);
    // MV3 service workers send no Origin; allowed but not CORS-readable.
    const noOrigin = await fetch(url);
    assert.equal(noOrigin.status, 200);
    assert.equal(noOrigin.headers.get("access-control-allow-origin"), null);
    const ok = await fetch(url, {
      headers: { Origin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop" },
    });
    assert.equal(ok.status, 200);
    const body = await ok.json() as { token?: string };
    assert.equal(body.token, bridge.token);
  } finally {
    await bridge.close();
  }
});
