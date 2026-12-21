"use strict";
(() => {
  // chrome-extension/background.ts
  var BRIDGE_BASE_PORT = 47611;
  var BRIDGE_PORT_RETRIES = 10;
  var RETRY_MS = 3e3;
  var ws = null;
  var connected = false;
  async function discover() {
    for (let i = 0; i < BRIDGE_PORT_RETRIES; i++) {
      const port = BRIDGE_BASE_PORT + i;
      try {
        const res = await fetch(`http://127.0.0.1:${port}/handshake`, {
          cache: "no-store",
          signal: AbortSignal.timeout(800)
        });
        if (!res.ok) continue;
        const data = await res.json();
        if (typeof data?.token === "string" && data.token) {
          return { port, token: data.token };
        }
      } catch {
      }
    }
    return null;
  }
  async function connect() {
    ws?.close();
    ws = null;
    const found = await discover();
    if (!found) {
      connected = false;
      setTimeout(connect, RETRY_MS);
      return;
    }
    const sock = new WebSocket(
      `ws://127.0.0.1:${found.port}/?token=${encodeURIComponent(found.token)}`
    );
    ws = sock;
    sock.onopen = () => {
      if (ws === sock) connected = true;
    };
    sock.onclose = () => {
      if (ws !== sock) return;
      ws = null;
      connected = false;
      setTimeout(connect, RETRY_MS);
    };
    sock.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
        if (tab?.id) chrome.tabs.sendMessage(tab.id, msg).catch(() => {
        });
      });
    };
  }
  chrome.action?.onClicked.addListener((tab) => {
    if (tab.id) chrome.tabs.sendMessage(tab.id, { type: "toggle" }).catch(() => {
    });
  });
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "bridge:status") {
      sendResponse({ connected });
      return true;
    }
    if (msg?.type === "bridge:send" && ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg.payload));
    }
  });
  connect();
})();
