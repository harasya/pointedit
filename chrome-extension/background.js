"use strict";
(() => {
  // chrome-extension/background.ts
  var ws = null;
  var token = "";
  chrome.storage?.local?.get(["pointeditPort", "pointeditToken"], (cfg) => {
    token = cfg.pointeditToken ?? "";
    connect(Number(cfg.pointeditPort ?? 0));
  });
  function connect(port) {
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
  chrome.action?.onClicked.addListener((tab) => {
    if (tab.id) chrome.tabs.sendMessage(tab.id, { type: "toggle" }).catch(() => {
    });
  });
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "bridge:send" && ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg.payload));
    }
  });
})();
