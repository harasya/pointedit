import * as vscode from "vscode";
import type { Bridge } from "../bridge/host";
import type { ChatRequest, ProjectConfig } from "../bridge/protocol";

export function createPanel(
  context: vscode.ExtensionContext,
  bridge: Bridge | undefined,
  projects: ProjectConfig[],
): vscode.WebviewPanel {
  const panel = vscode.window.createWebviewPanel(
    "pointedit.panel",
    "Pointedit",
    vscode.ViewColumn.Beside,
    { enableScripts: true, retainContextWhenHidden: true },
  );
  const scriptUri = panel.webview.asWebviewUri(
    vscode.Uri.joinPath(context.extensionUri, "media", "main.js"),
  );
  const nonce = String(Date.now());
  const port = bridge?.port ?? 0;
  const token = bridge?.token ?? "";
  panel.webview.html = renderHtml(
    scriptUri.toString(),
    nonce,
    port,
    token,
    projects,
  );

  panel.webview.onDidReceiveMessage(async (msg: unknown) => {
    if (!bridge || !msg || typeof msg !== "object") return;
    const m = msg as {
      type?: string;
      request?: ChatRequest | { proposalId: string; projectId: string };
      proposal?: never;
    };
    if (m.type === "chat:send" && m.request && "prompt" in m.request) {
      const out = await bridge.submitChat(m.request);
      if (typeof out !== "string") {
        panel.webview.postMessage({ type: "patch:propose", proposal: out });
      } else {
        panel.webview.postMessage({ type: "error", message: out });
      }
    }
    if (m.type === "patch:apply" && m.request && m.proposal) {
      const req = m.request as { projectId: string };
      await bridge.applyProposal(m.proposal, req.projectId);
    }
  });
  return panel;
}

function renderHtml(
  script: string,
  nonce: string,
  port: number,
  token: string,
  projects: ProjectConfig[],
): string {
  const data = JSON.stringify(projects).replace(/'/g, "&#39;");
  return `<!doctype html><html><head><meta charset="utf-8">
<style>
body{font:13px var(--vscode-font-family,sans-serif);padding:8px}
textarea{width:100%;min-height:60px;box-sizing:border-box}
.row{display:flex;gap:6px;margin:6px 0}
pre{white-space:pre-wrap;border:1px solid #444;padding:8px;overflow:auto;max-height:50vh}
</style></head><body>
<div id="app" data-port="${port}" data-token="${token}" data-projects='${data}'></div>
<div id="status">starting...</div>
<div class="row">
  <select id="project"></select>
  <select id="mode"><option value="edit">edit</option><option value="explain">explain</option></select>
</div>
<textarea id="prompt" placeholder="Describe the change..."></textarea>
<div class="row"><button id="send">Send</button></div>
<div id="proposal"></div>
<script nonce="${nonce}" src="${script}"></script>
</body></html>`;
}
