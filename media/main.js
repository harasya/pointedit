const root = document.getElementById("app");
const vscode = acquireVsCodeApi();
const port = root.dataset.port;
const token = root.dataset.token;
const projects = JSON.parse(root.dataset.projects || "[]");
let ws = null;
let lastSection = { selector: "", classes: [], text: "", htmlSnippet: "" };

function connect() {
  if (!port || !token) return setStatus("bridge not started");
  ws = new WebSocket(`ws://127.0.0.1:${port}/?token=${encodeURIComponent(token)}`);
  ws.onopen = () => setStatus("bridge connected");
  ws.onclose = () => setStatus("bridge disconnected");
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === "patch:propose") renderPatch(msg.proposal);
    if (msg.type === "error") renderError(msg.message);
  };
}

function setStatus(text) {
  const el = document.getElementById("status");
  if (el) el.textContent = text;
}

function renderPatch(proposal) {
  const box = document.getElementById("proposal");
  const pre = document.createElement("pre");
  pre.textContent = proposal.explanation + "\n\n" + proposal.diff;
  const approve = document.createElement("button");
  approve.textContent = "Approve";
  approve.onclick = () =>
    vscode.postMessage({
      type: "patch:apply",
      request: {
        proposalId: proposal.id,
        projectId: document.getElementById("project").value,
      },
      proposal,
    });
  const reject = document.createElement("button");
  reject.textContent = "Reject";
  reject.onclick = () => box.replaceChildren();
  const row = document.createElement("div");
  row.append(approve, reject);
  box.replaceChildren(row, pre);
}

function renderError(message) {
  const box = document.getElementById("proposal");
  const p = document.createElement("p");
  p.textContent = message;
  box.replaceChildren(p);
}

function sendChat() {
  const promptEl = document.getElementById("prompt");
  const prompt = promptEl.value.trim();
  if (!prompt) return;
  const projectId = document.getElementById("project").value;
  const request = {
    sectionId: "panel",
    selector: lastSection.selector,
    classes: lastSection.classes,
    text: lastSection.text,
    htmlSnippet: lastSection.htmlSnippet,
    prompt,
    projectId,
    mode: document.getElementById("mode").value,
  };
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "chat:send", request }));
  } else {
    vscode.postMessage({ type: "chat:send", request });
  }
  promptEl.value = "";
}

function init() {
  const project = document.getElementById("project");
  for (const p of projects) {
    const opt = document.createElement("option");
    opt.value = p.id;
    opt.textContent = `${p.id} (${p.urlPattern})`;
    project.append(opt);
  }
  document.getElementById("send").onclick = sendChat;
  document.getElementById("prompt").addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") sendChat();
  });
  window.addEventListener("message", (e) => {
    if (e.data?.type === "section:selected") lastSection = e.data.section;
  });
  connect();
}

init();
