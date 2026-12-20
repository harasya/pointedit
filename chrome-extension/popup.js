"use strict";
(() => {
  // chrome-extension/popup.ts
  var portEl = document.getElementById("port");
  var tokenEl = document.getElementById("token");
  var msgEl = document.getElementById("msg");
  var saveEl = document.getElementById("save");
  chrome.storage.local.get(["pointeditPort", "pointeditToken"], (cfg) => {
    portEl.value = String(cfg.pointeditPort ?? "");
    tokenEl.value = String(cfg.pointeditToken ?? "");
  });
  saveEl.onclick = () => {
    const port = Number(portEl.value);
    const token = tokenEl.value.trim();
    if (!Number.isInteger(port) || port <= 0 || port > 65535 || !token) {
      msgEl.textContent = "invalid";
      return;
    }
    chrome.storage.local.set({ pointeditPort: port, pointeditToken: token });
    chrome.runtime.sendMessage({ type: "bridge:reconnect" });
    msgEl.textContent = "saved";
  };
})();
