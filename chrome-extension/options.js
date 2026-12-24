"use strict";
(() => {
  // chrome-extension/options.ts
  var hostEl = document.getElementById("host");
  var portEl = document.getElementById("port");
  var statusEl = document.getElementById("status");
  var saveEl = document.getElementById("save");
  var testEl = document.getElementById("test");
  var projectsEl = document.getElementById("projects");
  var addProjectEl = document.getElementById("add-project");
  var aiBackendEl = document.getElementById("ai-backend");
  var aiKeyEl = document.getElementById("ai-key");
  var aiBaseUrlEl = document.getElementById("ai-base-url");
  var aiModelEl = document.getElementById("ai-model");
  var aiCommandEl = document.getElementById("ai-command");
  var HOST_RE = /^[A-Za-z0-9.-]{1,253}$/;
  var sshAllowlist = [];
  function show(text, error = false) {
    statusEl.textContent = text;
    statusEl.classList.toggle("error", error);
  }
  function errorText(err) {
    return err instanceof Error ? err.message : "failed";
  }
  async function ensureHostPermission(host) {
    if (host === "127.0.0.1" || host === "localhost") return true;
    if (!chrome.permissions?.request) return true;
    return chrome.permissions.request({ origins: [`http://${host}/*`] });
  }
  function readConnection() {
    const host = hostEl.value.trim() || "127.0.0.1";
    const port = Number(portEl.value || 47611);
    if (!HOST_RE.test(host)) {
      show("Invalid host name.", true);
      return null;
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      show("Port must be 1-65535.", true);
      return null;
    }
    return { host, port };
  }
  function makeInput(placeholder, value) {
    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = placeholder;
    input.value = value;
    return input;
  }
  function projectRow(project = {}) {
    const row = document.createElement("div");
    row.className = "project";
    const top = document.createElement("div");
    top.className = "grid2";
    const id = makeInput("id", project.id ?? "");
    const pattern = makeInput("localhost:3000", project.urlPattern ?? "");
    top.append(
      labeled("ID", id),
      labeled("URL pattern", pattern)
    );
    const middle = document.createElement("div");
    middle.className = "grid2";
    const root = makeInput("/path/to/project", project.root ?? "");
    const host = makeInput("optional", project.ssh?.host ?? "");
    middle.append(
      labeled("Root path", root),
      labeled("SSH host (optional)", host)
    );
    const sshPath = makeInput(
      "optional (required with SSH host)",
      project.ssh?.path ?? ""
    );
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "secondary project-remove";
    remove.textContent = "Remove";
    remove.onclick = () => row.remove();
    row.append(top, middle, labeled("SSH path (optional)", sshPath), remove);
    row.fields = {
      id,
      urlPattern: pattern,
      root,
      host,
      path: sshPath
    };
    return row;
  }
  function labeled(text, input) {
    const wrap = document.createElement("label");
    wrap.className = "field";
    const span = document.createElement("span");
    span.textContent = text;
    wrap.append(span, input);
    return wrap;
  }
  function renderProjects(list) {
    projectsEl.replaceChildren();
    for (const project of list) projectsEl.append(projectRow(project));
    if (list.length === 0) projectsEl.append(projectRow());
  }
  function collectProjects() {
    const out = [];
    for (const row of Array.from(projectsEl.querySelectorAll(".project"))) {
      const fields = row.fields;
      if (!fields) continue;
      const id = fields.id.value.trim();
      const urlPattern = fields.urlPattern.value.trim();
      const root = fields.root.value.trim();
      const host = fields.host.value.trim();
      const path = fields.path.value.trim();
      if (!id && !urlPattern && !root && !host && !path) continue;
      if (!id || !urlPattern || !root) return null;
      const project = { id, urlPattern, root };
      if (host || path) {
        if (!host || !path) return null;
        project.ssh = { host, path };
      }
      out.push(project);
    }
    return out;
  }
  function renderConfig(snapshot) {
    sshAllowlist = Array.isArray(snapshot.sshAllowlist) ? snapshot.sshAllowlist : [];
    renderProjects(snapshot.projects);
    aiBackendEl.value = snapshot.ai.backend || "auto";
    aiKeyEl.value = "";
    aiKeyEl.placeholder = snapshot.ai.hasApiKey ? "Stored \u2014 leave blank to keep" : "sk-...";
    aiBaseUrlEl.value = snapshot.ai.baseUrl || "";
    aiModelEl.value = snapshot.ai.model || "";
    aiCommandEl.value = snapshot.ai.command || "";
  }
  function bridgeCall(conn, payload) {
    return new Promise((resolve, reject) => {
      let ws = null;
      const fail = (err) => {
        clearTimeout(timer);
        ws?.close();
        reject(err);
      };
      const timer = setTimeout(() => fail(new Error("bridge timeout")), 6e3);
      (async () => {
        try {
          const res = await fetch(`http://${conn.host}:${conn.port}/handshake`, {
            cache: "no-store",
            signal: AbortSignal.timeout(1500)
          });
          if (!res.ok) throw new Error(`handshake ${res.status}`);
          const data = await res.json();
          if (typeof data.token !== "string" || !data.token) {
            throw new Error("bad handshake");
          }
          ws = new WebSocket(
            `ws://${conn.host}:${conn.port}/?token=${encodeURIComponent(data.token)}`
          );
          ws.onopen = () => ws?.send(JSON.stringify(payload));
          ws.onerror = () => fail(new Error("websocket failed"));
          ws.onmessage = (ev) => {
            let msg;
            try {
              msg = JSON.parse(String(ev.data));
            } catch {
              return;
            }
            if (msg.type === "error") {
              fail(new Error(msg.message || "bridge error"));
            }
            if (msg.type === "config:data" && msg.config) {
              clearTimeout(timer);
              ws?.close();
              resolve(msg.config);
            }
          };
        } catch (err) {
          fail(err instanceof Error ? err : new Error("failed"));
        }
      })();
    });
  }
  async function loadConnection() {
    const stored = await chrome.storage.local.get([
      "pointeditHost",
      "pointeditPort"
    ]);
    hostEl.value = typeof stored.pointeditHost === "string" ? stored.pointeditHost : "127.0.0.1";
    portEl.value = String(
      typeof stored.pointeditPort === "number" ? stored.pointeditPort : 47611
    );
  }
  async function loadSettings() {
    const conn = readConnection();
    if (!conn) return;
    try {
      const snapshot = await bridgeCall(conn, { type: "config:get" });
      renderConfig(snapshot);
      show(`Connected to bridge ${conn.host}:${conn.port}.`);
    } catch (err) {
      renderConfig({
        projects: [],
        sshAllowlist: [],
        ai: {
          backend: "auto",
          baseUrl: "",
          model: "",
          command: "",
          hasApiKey: false
        }
      });
      show(
        `Bridge not connected (${errorText(err)}). Connection can be saved, but project/AI settings need the bridge running.`,
        true
      );
    }
  }
  saveEl.onclick = async () => {
    const conn = readConnection();
    if (!conn) return;
    const projects = collectProjects();
    if (!projects) {
      show(
        "Each project needs ID, URL pattern, root (and SSH both host+path).",
        true
      );
      return;
    }
    const apiKey = aiKeyEl.value.trim();
    const ai = {
      backend: aiBackendEl.value || "auto",
      baseUrl: aiBaseUrlEl.value.trim(),
      model: aiModelEl.value.trim(),
      command: aiCommandEl.value.trim(),
      ...apiKey ? { apiKey } : {}
    };
    const allowed = await ensureHostPermission(conn.host);
    if (!allowed) {
      show(`Permission denied for http://${conn.host}/*`, true);
      return;
    }
    await chrome.storage.local.set({
      pointeditHost: conn.host,
      pointeditPort: conn.port
    });
    void chrome.runtime.sendMessage({ type: "bridge:reconnect" });
    show("Saving...");
    try {
      const snapshot = await bridgeCall(conn, {
        type: "config:save",
        config: { projects, sshAllowlist, ai }
      });
      renderConfig(snapshot);
      show(`Saved settings to bridge ${conn.host}:${conn.port}.`);
    } catch (err) {
      show(
        `Connection saved, but bridge settings not saved: ${errorText(err)}`,
        true
      );
    }
  };
  testEl.onclick = async () => {
    const conn = readConnection();
    if (!conn) return;
    const allowed = await ensureHostPermission(conn.host);
    if (!allowed) {
      show(`Permission denied for http://${conn.host}/*`, true);
      return;
    }
    show("Testing...");
    try {
      const res = await fetch(`http://${conn.host}:${conn.port}/handshake`, {
        cache: "no-store",
        signal: AbortSignal.timeout(1200)
      });
      const data = await res.json();
      if (res.ok && typeof data.token === "string") {
        show(`Bridge reachable at ${conn.host}:${conn.port}.`);
      } else {
        show("Handshake rejected.", true);
      }
    } catch {
      show(`No bridge at ${conn.host}:${conn.port}.`, true);
    }
  };
  addProjectEl.onclick = () => {
    projectsEl.append(projectRow());
  };
  void loadConnection().then(loadSettings);
})();
