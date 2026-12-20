const root = document.getElementById("app");
const port = root && root.dataset.port;
const token = root && root.dataset.token;
const vscode = acquireVsCodeApi();
let ws = null;

function connect() {
  if (!port || !token) return;
  ws = new WebSocket(`ws://127.0.0.1:${port}/?token=${encodeURIComponent(token)}`);
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === "patch:propose") renderPatch(msg.proposal);
    if (msg.type === "error") renderError(msg.message);
  };
}

function renderPatch(proposal) {
  if (!root) return;
  const wrap = document.createElement("pre");
  wrap.textContent = proposal.explanation + "\n\n" + proposal.diff;
  const apply = document.createElement("button");
  apply.textContent = "Approve";
  apply.onclick = () =>
    vscode.postMessage({
      type: "patch:apply",
      request: { proposalId: proposal.id, projectId: "local" },
      proposal,
    });
  root.replaceChildren(apply, wrap);
}

function renderError(message) {
  if (!root) return;
  const el = document.createElement("p");
  el.textContent = message;
  root.append(el);
}

connect();
