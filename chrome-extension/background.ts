const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_PORT = 47611;
const PORT_RETRIES = 10;
const RETRY_MS = 3000;

type BridgeConfig = { host: string; port: number };

let ws: WebSocket | null = null;
let connected = false;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let lastTabId: number | undefined;
let projects: unknown[] = [];
const pending: Array<{
  tabId?: number;
  payload: unknown;
  timer: ReturnType<typeof setTimeout>;
}> = [];

function cleanHost(raw: unknown): string {
  const value = typeof raw === "string" ? raw.trim() : "";
  return /^[A-Za-z0-9.-]+$/.test(value) && value.length <= 253
    ? value
    : DEFAULT_HOST;
}

function cleanPort(raw: unknown): number {
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 && value <= 65535
    ? value
    : DEFAULT_PORT;
}

async function bridgeConfig(): Promise<BridgeConfig> {
  const stored = await chrome.storage.local.get(["pointeditHost", "pointeditPort"]);
  return {
    host: cleanHost(stored.pointeditHost),
    port: cleanPort(stored.pointeditPort),
  };
}

function notify(tabId: number | undefined, msg: unknown) {
  if (!tabId) return;
  chrome.tabs.sendMessage(tabId, msg).catch(() => {});
}

function broadcastAll(msg: unknown) {
  chrome.tabs.query({}, (tabs) => {
    for (const tab of tabs) {
      if (tab.id) notify(tab.id, msg);
    }
  });
}

function broadcastStatus(cfg: BridgeConfig) {
  broadcastAll({ type: "bridge:status", ...cfg, connected, projects });
}

type Handshake = { port: number; token: string };

async function discover(cfg: BridgeConfig): Promise<Handshake | null> {
  const attempts = cfg.host === DEFAULT_HOST ? PORT_RETRIES : 1;
  for (let i = 0; i < attempts; i++) {
    const port = cfg.port + i;
    try {
      const res = await fetch(`http://${cfg.host}:${port}/handshake`, {
        cache: "no-store",
        signal: AbortSignal.timeout(800),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as { token?: unknown };
      if (typeof data?.token === "string" && data.token) {
        return { port, token: data.token };
      }
    } catch {
      // bridge not up on this port
    }
  }
  return null;
}

function flushPending() {
  for (const item of pending.splice(0)) {
    clearTimeout(item.timer);
    ws?.send(JSON.stringify(item.payload));
  }
}

async function connect() {
  clearTimeout(retryTimer);
  retryTimer = undefined;
  ws?.close();
  ws = null;
  const cfg = await bridgeConfig();
  const found = await discover(cfg);
  if (!found) {
    if (connected) {
      connected = false;
      broadcastStatus(cfg);
    }
    retryTimer = setTimeout(connect, RETRY_MS);
    return;
  }
  const sock = new WebSocket(
    `ws://${cfg.host}:${found.port}/?token=${encodeURIComponent(found.token)}`,
  );
  ws = sock;
  sock.onopen = () => {
    if (ws !== sock) return;
    connected = true;
    broadcastStatus({ host: cfg.host, port: found.port });
    flushPending();
    sock.send(JSON.stringify({ type: "config:get" }));
  };
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null;
    if (connected) {
      connected = false;
      broadcastStatus(cfg);
    }
    retryTimer = setTimeout(connect, RETRY_MS);
  };
  sock.onmessage = (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg?.type === "config:data") {
      const cfgProjects = msg.config?.projects;
      projects = Array.isArray(cfgProjects) ? cfgProjects : [];
      broadcastAll({ type: "config:projects", projects });
      return;
    }
    const target = lastTabId;
    if (target) {
      notify(target, msg);
      return;
    }
    chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
      notify(tab?.id, msg);
    });
  };
}

async function toggleOnTab(tabId: number) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: "toggle" });
    return;
  } catch {
    // Content script not injected yet (e.g. custom LAN or staging origin).
  }
  try {
    await chrome.scripting.insertCSS({ target: { tabId }, files: ["content.css"] });
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
    await chrome.tabs.sendMessage(tabId, { type: "toggle" });
  } catch {
    // Restricted page (chrome://, Web Store, etc.).
  }
}

chrome.action?.onClicked.addListener((tab) => {
  if (tab.id) void toggleOnTab(tab.id);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "bridge:status") {
    void bridgeConfig().then((cfg) =>
      sendResponse({ connected, ...cfg, projects }),
    );
    return true;
  }
  if (msg?.type === "open:options") {
    void chrome.windows.create({
      url: chrome.runtime.getURL("options.html"),
      type: "popup",
      width: 480,
      height: 680,
    });
    sendResponse({ ok: true });
    return false;
  }
  if (msg?.type === "bridge:reconnect") {
    void connect().then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg?.type === "bridge:send") {
    const tabId = sender.tab?.id;
    lastTabId = tabId ?? lastTabId;
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg.payload));
    } else {
      // Service worker may have just woken up; hold the send until connect().
      const payload = msg.payload;
      const timer = setTimeout(() => {
        const idx = pending.findIndex((p) => p.payload === payload);
        if (idx === -1) return;
        pending.splice(idx, 1);
        notify(tabId, {
          type: "error",
          message:
            "Bridge not connected. Start it or set host/port in extension options.",
        });
      }, 4000);
      pending.push({ tabId, payload, timer });
    }
  }
});

connect();
