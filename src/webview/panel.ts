import * as vscode from "vscode";
import type { Bridge } from "../bridge/host";

export function createPanel(
  context: vscode.ExtensionContext,
  bridge: Bridge | undefined,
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
  panel.webview.html = renderHtml(scriptUri.toString(), nonce, port, token);

  panel.webview.onDidReceiveMessage(async (msg: unknown) => {
    if (!bridge || !msg || typeof msg !== "object") return;
    const m = msg as { type?: string; request?: never; proposal?: never };
    if (m.type === "chat:send" && m.request) {
      const out = await bridge.submitChat(m.request);
      if (typeof out !== "string") {
        panel.webview.postMessage({ type: "patch:propose", proposal: out });
      } else {
        panel.webview.postMessage({ type: "error", message: out });
      }
    }
    if (m.type === "patch:apply" && m.request && m.proposal) {
      await bridge.applyProposal(m.proposal, (m.request as { projectId: string }).projectId);
    }
  });
  return panel;
}

function renderHtml(
  script: string,
  nonce: string,
  port: number,
  token: string,
): string {
  return `<!doctype html><html><body>
<div id="app" data-port="${port}" data-token="${token}"></div>
<script nonce="${nonce}" src="${script}"></script>
</body></html>`;
}
