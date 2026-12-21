import type { ProjectConfig } from "../bridge/protocol";

export interface PanelHtmlOptions {
  script: string;
  previewScript: string;
  style: string;
  logo: string;
  nonce: string;
  projects: ProjectConfig[];
  cspSource: string;
  port: number;
  chromeConnected: boolean;
  chromiumRunning: boolean;
  aiBaseUrl: string;
  aiModel: string;
  aiBackend: string;
  aiCommand: string;
  hasApiKey: boolean;
}

export interface SidebarHtmlOptions {
  script: string;
  style: string;
  logo: string;
  nonce: string;
  projects: ProjectConfig[];
  cspSource: string;
}

function cspFor(nonce: string, cspSource: string): string {
  return [
    "default-src 'none'",
    `script-src 'nonce-${nonce}' ${cspSource}`,
    `style-src 'nonce-${nonce}' ${cspSource}`,
    `img-src ${cspSource} data:`,
  ].join("; ");
}

const CHAT_HEADER = `<header class="chat-header">
  <div class="chat-header-actions">
    <button id="clear-section" type="button" class="ghost-btn" title="Clear selection" hidden>
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>
    </button>
  </div>
</header>`;

const CHAT_BODY = `<p id="empty" class="notice">No projects configured. Set pointedit.projects or open a workspace folder.</p>
<section id="outline-wrap" class="outline-wrap" hidden>
  <div id="outline" class="outline"></div>
</section>
<section id="result" class="thread"></section>
<footer class="chat-footer">
  <div class="composer">
    <div class="composer-top">
      <label class="composer-field project-field">
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M2 4.5h4l1.2 1.5H14v6.5H2z"/></svg>
        <select id="project" aria-label="Project"></select>
      </label>
      <span id="composer-selector" class="composer-sel"></span>
    </div>
    <textarea id="prompt" placeholder="Ask anything about this selection..."></textarea>
    <div class="composer-bar">
      <div id="mode" class="mode-tabs" role="tablist" aria-label="Mode">
        <button type="button" class="mode-tab active" role="tab" aria-selected="true" data-mode="edit">Edit</button>
        <button type="button" class="mode-tab" role="tab" aria-selected="false" data-mode="explain">Explain</button>
      </div>
      <button id="send" type="button" class="send-icon-btn" title="Send message">
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10M9 4l4 4-4 4"/></svg>
      </button>
    </div>
  </div>
</footer>`;

const esc = (value: string) => value.replace(/"/g, "&quot;");

function backendOptions(selected: string): string {
  const items: Array<[string, string]> = [
    ["auto", "Auto"],
    ["http", "HTTP"],
    ["opencode", "OpenCode CLI"],
    ["antigravity", "Antigravity CLI"],
    ["codex", "Codex CLI"],
    ["custom", "Custom Command"],
  ];
  return items
    .map(
      ([value, label]) =>
        `<option value="${value}"${value === selected ? " selected" : ""}>${label}</option>`,
    )
    .join("");
}

function configModal(
  opts: Pick<
    PanelHtmlOptions,
    "aiBaseUrl" | "aiModel" | "aiBackend" | "aiCommand" | "hasApiKey"
  >,
): string {
  const keyPlaceholder = opts.hasApiKey
    ? "Stored — leave blank to keep"
    : "sk-...";
  return `<div id="config-modal" class="modal" hidden>
  <div class="modal-card" role="dialog" aria-modal="true" aria-label="Settings">
    <header class="modal-head">
      <span class="title">Settings</span>
      <button id="config-close" type="button" class="ghost-btn" title="Close">&#215;</button>
    </header>
    <div class="modal-tabs" role="tablist" aria-label="Settings sections">
      <button type="button" class="modal-tab active" role="tab" aria-selected="true" data-tab="projects">Projects</button>
      <button type="button" class="modal-tab" role="tab" aria-selected="false" data-tab="ai">AI</button>
      <button type="button" class="modal-tab" role="tab" aria-selected="false" data-tab="json">JSON</button>
    </div>
    <section class="modal-pane config-rows" data-pane="projects">
      <div class="pane-actions">
        <button id="config-add" type="button" class="secondary">+ Add project</button>
      </div>
      <div id="config-rows" class="config-rows"></div>
    </section>
    <section class="modal-pane" data-pane="ai" hidden>
      <label class="field">
        <span class="label">Backend</span>
        <select id="ai-backend">${backendOptions(opts.aiBackend)}</select>
      </label>
      <label class="field">
        <span class="label">API key</span>
        <input id="ai-key" type="password" autocomplete="off" placeholder="${keyPlaceholder}">
      </label>
      <label class="field">
        <span class="label">Base URL (optional)</span>
        <input id="ai-base-url" type="text" placeholder="https://api.openai.com/v1"
          value="${esc(opts.aiBaseUrl)}">
      </label>
      <label class="field">
        <span class="label">Model (optional)</span>
        <input id="ai-model" type="text" placeholder="gpt-4o-mini"
          value="${esc(opts.aiModel)}">
      </label>
      <label class="field">
        <span class="label">Custom command (sh -c, prompt on stdin)</span>
        <input id="ai-command" type="text" placeholder="my-ai --plan"
          value="${esc(opts.aiCommand)}">
      </label>
    </section>
    <section class="modal-pane" data-pane="json" hidden>
      <pre id="config-json" class="config-json"></pre>
    </section>
    <footer class="modal-foot">
      <span id="config-error" class="error" role="alert"></span>
      <button id="config-cancel" type="button" class="secondary">Cancel</button>
      <button id="config-save" type="button">Save</button>
    </footer>
  </div>
</div>`;
}

export function renderSidebarHtml(opts: SidebarHtmlOptions): string {
  const data = JSON.stringify(opts.projects).replace(/'/g, "&#39;");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${cspFor(opts.nonce, opts.cspSource)}">
<link nonce="${opts.nonce}" rel="stylesheet" href="${opts.style}">
</head><body>
<main id="app" class="application sidebar-app" data-projects='${data}' data-logo="${opts.logo}">
  <aside class="chat-pane sidebar-chat-pane">
    ${CHAT_HEADER}
    ${CHAT_BODY}
  </aside>
</main>
<script nonce="${opts.nonce}" src="${opts.script}"></script>
</body></html>`;
}

export function renderPanelHtml(opts: PanelHtmlOptions): string {
  const data = JSON.stringify(opts.projects).replace(/'/g, "&#39;");
  const bridgeText = opts.port ? "Bridge: Connected" : "Bridge: Off";
  const bridgeState = opts.port ? "ok" : "idle";
  const chromeText = opts.chromeConnected ? "Chrome: On" : "Chrome: Off";
  const chromiumText = opts.chromiumRunning ? "Chromium: running" : "Chromium: idle";
  const chromiumState = opts.chromiumRunning ? "ok" : "idle";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${cspFor(opts.nonce, opts.cspSource)}">
<link nonce="${opts.nonce}" rel="stylesheet" href="${opts.style}">
</head><body>
<main id="app" class="application" data-projects='${data}' data-port="${opts.port}" data-chrome="${opts.chromeConnected}">
  <header class="topbar">
    <div class="topbar-brand">
      <img class="brand-logo" src="${opts.logo}" alt="pointedit" width="20" height="20">
      <span class="brand-name">pointedit</span>
      <span class="version-badge">v0.1.0</span>
      <span class="brand-sep">&mdash;</span>
      <span class="brand-sub">AI-assisted DOM debugging</span>
    </div>
    <div class="topbar-status">
      <span id="bridge-pill" class="pill" data-state="${bridgeState}" title="Bridge port ${opts.port}"><span class="dot"></span>${bridgeText}</span>
      <span id="chromium-pill" class="pill" data-state="${chromiumState}"><span class="dot"></span>${chromiumText}</span>
      <span id="chrome-pill" class="pill" data-state="${opts.chromeConnected ? "ok" : "idle"}"><span class="dot"></span>${chromeText}</span>
      <span id="status" class="status" role="status">ready</span>
      <div class="topbar-actions">
        <button id="topbar-refresh" type="button" class="ghost-btn" title="Refresh preview">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M13.5 8a5.5 5.5 0 1 1-1.4-3.7"/><path d="M13.5 2.5v2.8h-2.8"/></svg>
        </button>
        <button id="open-config" type="button" class="ghost-btn" title="Project settings">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
        </button>
      </div>
    </div>
  </header>
  <div id="workspace" class="workspace panel-only">
    <section class="preview-pane">
      <div class="browser-tabs">
        <div class="browser-tab active">
          <span id="tab-title" class="tab-title">http://localhost:3000</span>
        </div>
        <span class="tab-spacer"></span>
      </div>
      <div class="browser-bar">
        <div class="nav-btns">
          <button id="nav-back" type="button" class="ghost-btn" title="Back" disabled>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3.5L5.5 8 10 12.5"/></svg>
          </button>
          <button id="nav-forward" type="button" class="ghost-btn" title="Forward" disabled>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5L10.5 8 6 12.5"/></svg>
          </button>
          <button id="reload" type="button" class="ghost-btn" title="Reload preview" disabled>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M13.5 8a5.5 5.5 0 1 1-1.4-3.7"/><path d="M13.5 2.5v2.8h-2.8"/></svg>
          </button>
        </div>
        <div class="url-box">
          <span class="url-progress" aria-hidden="true"></span>
          <span class="url-spinner" aria-hidden="true"></span>
          <svg class="lock-icon" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>
          <input id="url" class="url-input" type="url" placeholder="http://localhost:3000" value="http://localhost:3000">
          <button id="open" type="button" class="url-go" title="Open URL">Go</button>
        </div>
        <div class="viewport-toggle" role="group" aria-label="Viewport">
          <button id="vp-mobile" type="button" class="ghost-btn" title="Mobile (390px)">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="4.5" y="1.5" width="7" height="13" rx="1.5"/><path d="M7.5 12.5h1"/></svg>
          </button>
          <button id="vp-tablet" type="button" class="ghost-btn" title="Tablet (768px)">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="3" y="2" width="10" height="12" rx="1.5"/><path d="M7.5 12h1"/></svg>
          </button>
          <button id="vp-desktop" type="button" class="ghost-btn active" title="Desktop (1280px)">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="1.5" y="2.5" width="13" height="9" rx="1.2"/><path d="M6 13.5h4M8 11.5v2"/></svg>
          </button>
        </div>
      </div>
      <div id="preview-empty" class="preview-empty">
        <img class="welcome-mark" src="${opts.logo}" alt="" width="64" height="64">
        <p class="empty-title">Web Page Preview</p>
        <p class="empty-sub">Enter a localhost URL above and press <strong>Enter</strong> or click <strong>Go</strong> to inspect sections and edit with AI.</p>
      </div>
      <div id="preview-wrap" class="preview-wrap" hidden>
        <div id="preview-stage" class="preview-stage"></div>
      </div>
    </section>
  </div>
  ${configModal(opts)}
</main>
<script nonce="${opts.nonce}" src="${opts.previewScript}"></script>
<script nonce="${opts.nonce}" src="${opts.script}"></script>
</body></html>`;
}
