"use strict";
(() => {
  // chrome-extension/popup.ts
  var msgEl = document.getElementById("msg");
  chrome.runtime.sendMessage({ type: "bridge:status" }, (res) => {
    const connected = Boolean(res?.connected);
    msgEl.textContent = connected ? "Connected to Pointedit" : "Waiting for Pointedit bridge...";
    msgEl.dataset.state = connected ? "ok" : "wait";
  });
})();
