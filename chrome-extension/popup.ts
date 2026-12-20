const portEl = document.getElementById("port") as HTMLInputElement;
const tokenEl = document.getElementById("token") as HTMLInputElement;
const msgEl = document.getElementById("msg") as HTMLSpanElement;
const saveEl = document.getElementById("save") as HTMLButtonElement;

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
