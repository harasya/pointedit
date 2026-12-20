"use strict";
(() => {
  // chrome-extension/background.ts
  var ws = null;
  var token = "";
  function connect(port) {
    ws?.close();
    ws = null;
    if (!port || !token) return;
    ws = new WebSocket(`ws://127.0.0.1:${port}/?token=${encodeURIComponent(token)}`);
    ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
        if (tab?.id) chrome.tabs.sendMessage(tab.id, msg).catch(() => {
        });
      });
    };
  }
  function reload() {
    chrome.storage.local.get(["pointeditPort", "pointeditToken"], (cfg) => {
      token = cfg.pointeditToken ?? "";
      connect(Number(cfg.pointeditPort ?? 0));
    });
  }
  chrome.storage?.onChanged?.addListener((changes) => {
    if (changes.pointeditPort || changes.pointeditToken) reload();
  });
  chrome.action?.onClicked.addListener((tab) => {
    if (tab.id) chrome.tabs.sendMessage(tab.id, { type: "toggle" }).catch(() => {
    });
  });
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "bridge:reconnect") return reload();
    if (msg?.type === "bridge:send" && ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg.payload));
    }
  });
  reload();
})();
