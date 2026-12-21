const vscode = acquireVsCodeApi();
const root = document.getElementById("app");
let projects = JSON.parse(root?.dataset.projects || "[]");
const statusEl = document.getElementById("status");
const chromePill = document.getElementById("chrome-pill");
const chromiumPill = document.getElementById("chromium-pill");
const urlEl = document.getElementById("url");
const urlBoxEl = document.querySelector(".url-box");
const openEl = document.getElementById("open");
const reloadEl = document.getElementById("reload");
const topbarRefreshEl = document.getElementById("topbar-refresh");
const tabTitleEl = document.getElementById("tab-title");
const vpDesktopEl = document.getElementById("vp-desktop");
const vpTabletEl = document.getElementById("vp-tablet");
const vpMobileEl = document.getElementById("vp-mobile");
const previewUI = window.PreviewUI;
const openConfigEl = document.getElementById("open-config");
const configModalEl = document.getElementById("config-modal");
const configRowsEl = document.getElementById("config-rows");
const configErrorEl = document.getElementById("config-error");
const configAddEl = document.getElementById("config-add");
const configCloseEl = document.getElementById("config-close");
const configCancelEl = document.getElementById("config-cancel");
const configSaveEl = document.getElementById("config-save");
const aiKeyEl = document.getElementById("ai-key");
const aiBaseUrlEl = document.getElementById("ai-base-url");
const aiModelEl = document.getElementById("ai-model");
const aiBackendEl = document.getElementById("ai-backend");
const aiCommandEl = document.getElementById("ai-command");
const configJsonEl = document.getElementById("config-json");
const modalTabs = Array.from(document.querySelectorAll(".modal-tab"));
const modalPanes = Array.from(document.querySelectorAll(".modal-pane"));
let activeTab = "projects";

const state = {
  currentUrl: "",
  viewport: "desktop",
  opening: false,
};

function setUrlLoading(loading) {
  urlBoxEl?.classList.toggle("loading", loading);
}

function setStatus(text, isError = false) {
  if (!statusEl) return;
  statusEl.textContent = text;
  statusEl.dataset.state = isError ? "error" : "ok";
}

function setChrome(connected) {
  if (!chromePill) return;
  chromePill.innerHTML = `<span class="dot"></span>Chrome: ${connected ? "On" : "Off"}`;
  chromePill.dataset.state = connected ? "ok" : "idle";
}

function setChromium(running) {
  if (!chromiumPill) return;
  chromiumPill.innerHTML = `<span class="dot"></span>Chromium: ${running ? "running" : "idle"}`;
  chromiumPill.dataset.state = running ? "ok" : "idle";
}

function post(type, payload) {
  vscode.postMessage({ type, ...payload });
}

function configRowEl(project = {}) {
  const row = document.createElement("div");
  row.className = "config-row";
  const fields = [
    ["id", "ID", project.id ?? ""],
    ["urlPattern", "URL pattern", project.urlPattern ?? ""],
    ["root", "Root path", project.root ?? ""],
    ["host", "SSH host (optional)", project.ssh?.host ?? ""],
    ["path", "SSH path (optional)", project.ssh?.path ?? ""],
  ];
  for (const [key, label, value] of fields) {
    const wrap = document.createElement("label");
    wrap.className = "field";
    const span = document.createElement("span");
    span.className = "label";
    span.textContent = label;
    const input = document.createElement("input");
    input.type = "text";
    input.dataset.key = key;
    input.value = value;
    input.placeholder = key === "urlPattern" ? "https://dev.example.com" : "";
    wrap.append(span, input);
    row.append(wrap);
  }
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "secondary config-remove";
  remove.textContent = "Remove";
  remove.onclick = () => row.remove();
  row.append(remove);
  return row;
}

function renderConfigRows(list) {
  configRowsEl.replaceChildren();
  for (const project of list) configRowsEl.append(configRowEl(project));
  if (!list.length) configRowsEl.append(configRowEl());
}

function collectProjects() {
  const out = [];
  for (const row of configRowsEl.querySelectorAll(".config-row")) {
    const val = (key) => row.querySelector(`[data-key="${key}"]`)?.value.trim() ?? "";
    const id = val("id");
    const urlPattern = val("urlPattern");
    const root = val("root");
    const host = val("host");
    const path = val("path");
    if (!id && !urlPattern && !root && !host && !path) continue;
    if (!id || !urlPattern || !root) return null;
    const cfg = { id, urlPattern, root };
    if (host || path) {
      if (!host || !path) return null;
      cfg.ssh = { host, path };
    }
    out.push(cfg);
  }
  return out;
}

function collectAi() {
  return {
    apiKey: aiKeyEl?.value ?? "",
    baseUrl: aiBaseUrlEl?.value ?? "",
    model: aiModelEl?.value ?? "",
    backend: aiBackendEl?.value ?? "auto",
    command: aiCommandEl?.value ?? "",
  };
}

function refreshJson() {
  if (!configJsonEl) return;
  const ai = collectAi();
  const preview = {
    projects: collectProjects() ?? [],
    ai: {
      backend: ai.backend,
      apiKey: ai.apiKey.trim() ? "(will be stored in SecretStorage)" : "(unchanged)",
      baseUrl: ai.baseUrl.trim(),
      model: ai.model.trim(),
      command: ai.command.trim(),
    },
  };
  configJsonEl.textContent = JSON.stringify(preview, null, 2);
}

function setTab(tab) {
  activeTab = tab;
  for (const el of modalTabs) {
    const on = el.dataset.tab === tab;
    el.classList.toggle("active", on);
    el.setAttribute("aria-selected", on ? "true" : "false");
  }
  for (const pane of modalPanes) {
    pane.hidden = pane.dataset.pane !== tab;
  }
  refreshJson();
}

function openConfig() {
  if (!configModalEl) return;
  configErrorEl.textContent = "";
  renderConfigRows(projects);
  setTab("projects");
  configModalEl.hidden = false;
}

function closeConfig() {
  if (configModalEl) configModalEl.hidden = true;
}

function saveConfig() {
  const projectsOut = collectProjects();
  if (!projectsOut) {
    configErrorEl.textContent = "Each project needs ID, URL pattern, root (and SSH both host+path).";
    return;
  }
  configErrorEl.textContent = "";
  const ai = collectAi();
  if (aiKeyEl && ai.apiKey.trim()) {
    aiKeyEl.value = "";
    aiKeyEl.placeholder = "Stored — leave blank to keep";
  }
  post("config:save", { projects: projectsOut, ai });
}

function setViewport(mode) {
  state.viewport =
    mode === "mobile" ? "mobile" : mode === "tablet" ? "tablet" : "desktop";
  if (vpDesktopEl) vpDesktopEl.classList.toggle("active", state.viewport === "desktop");
  if (vpTabletEl) vpTabletEl.classList.toggle("active", state.viewport === "tablet");
  if (vpMobileEl) vpMobileEl.classList.toggle("active", state.viewport === "mobile");
  if (state.currentUrl) openPreview(state.currentUrl);
}

function openPreview(targetUrl) {
  const url = (targetUrl ?? (urlEl ? urlEl.value.trim() : "")).trim();
  if (!url) {
    setStatus("enter a localhost url", true);
    return;
  }
  if (state.opening) return;
  state.opening = true;
  setUrlLoading(true);
  state.currentUrl = url;
  if (urlEl && urlEl.value !== url) urlEl.value = url;
  if (tabTitleEl) tabTitleEl.textContent = url;
  if (openEl) openEl.disabled = true;
  if (reloadEl) reloadEl.disabled = true;
  post("preview:open", { url, viewport: state.viewport });
}

window.addEventListener("message", (event) => {
  const msg = event.data;
  if (msg?.type === "preview:status") {
    if (typeof msg.chromiumRunning === "boolean") setChromium(msg.chromiumRunning);
  }
  if (msg?.type === "preview:update") {
    state.opening = false;
    setUrlLoading(false);
    if (openEl) openEl.disabled = false;
    if (reloadEl) reloadEl.disabled = false;
    if (typeof msg.chromiumRunning === "boolean") setChromium(msg.chromiumRunning);
    previewUI?.setPreview(msg);
    if (msg.url) {
      state.currentUrl = msg.url;
      if (urlEl && urlEl.value !== msg.url) urlEl.value = msg.url;
      if (tabTitleEl) tabTitleEl.textContent = msg.url;
    }
    setStatus("");
  }
  if (msg?.type === "project:selected") {
    setUrlLoading(false);
    state.currentUrl = "";
    if (urlEl) urlEl.value = msg.url;
    if (tabTitleEl) tabTitleEl.textContent = msg.url;
    if (reloadEl) reloadEl.disabled = true;
  }
  if (msg?.type === "sections:update") previewUI?.setSections(msg.sections ?? []);
  if (msg?.type === "preview:picked") {
    if (msg.section) {
      previewUI?.setSelected(msg.section);
      previewUI?.openPopover();
      setStatus("component selected");
    } else {
      setStatus("no element at point", true);
    }
  }
  if (msg?.type === "bridge:status") setChrome(msg.chromeConnected);
  if (msg?.type === "config:updated") {
    projects = Array.isArray(msg.projects) ? msg.projects : [];
    closeConfig();
    setStatus("projects saved");
  }
  if (msg?.type === "patch:applied") {
    setStatus("reloading");
    setUrlLoading(true);
    post("preview:reload");
  }
  if (msg?.type === "error") {
    state.opening = false;
    setUrlLoading(false);
    if (openEl) openEl.disabled = false;
    if (reloadEl) reloadEl.disabled = !state.currentUrl;
    setStatus(msg.message || "request failed", true);
  }
});

if (openEl) openEl.onclick = () => openPreview();
if (reloadEl) reloadEl.onclick = () => openPreview(state.currentUrl);
if (topbarRefreshEl) {
  topbarRefreshEl.onclick = () => openPreview(state.currentUrl || urlEl?.value);
}
if (vpDesktopEl) vpDesktopEl.onclick = () => setViewport("desktop");
if (vpTabletEl) vpTabletEl.onclick = () => setViewport("tablet");
if (vpMobileEl) vpMobileEl.onclick = () => setViewport("mobile");
if (openConfigEl) openConfigEl.onclick = () => openConfig();
if (configAddEl) configAddEl.onclick = () => {
  configRowsEl.append(configRowEl());
  refreshJson();
};
for (const tab of modalTabs) tab.onclick = () => setTab(tab.dataset.tab);
if (configModalEl) {
  configModalEl.addEventListener("input", refreshJson);
  configModalEl.addEventListener("change", refreshJson);
}
if (configCloseEl) configCloseEl.onclick = () => closeConfig();
if (configCancelEl) configCancelEl.onclick = () => closeConfig();
if (configSaveEl) configSaveEl.onclick = () => saveConfig();
if (configModalEl) {
  configModalEl.addEventListener("click", (event) => {
    if (event.target === configModalEl) closeConfig();
  });
}
if (urlEl) {
  urlEl.addEventListener("keydown", (event) => {
    if (event.key === "Enter") openPreview();
  });
}
previewUI?.init(
  (sec) => previewUI.setSelected(sec),
  (sec, text) => post("preview:prompt", { section: sec, text }),
  (x, y) => post("preview:pick", { x, y }),
  (x, y) => {
    setUrlLoading(true);
    post("preview:click", { x, y });
  },
);
setChrome(root?.dataset.chrome === "true");
