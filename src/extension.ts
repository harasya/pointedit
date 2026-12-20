import * as vscode from "vscode";
import { createPanel } from "./webview/panel";
import { startBridge, type Bridge } from "./bridge/host";
import type { ProjectConfig } from "./bridge/protocol";

export async function activate(context: vscode.ExtensionContext) {
  const cfg = vscode.workspace.getConfiguration("pointedit");
  const projects = cfg.get<ProjectConfig[]>("projects", []);
  const sshAllowlist = cfg.get<string[]>("sshAllowlist", []);
  const bridge: Bridge = await startBridge({
    projects,
    sshAllowlist,
    backupDir: context.globalStorageUri.fsPath,
  });
  context.subscriptions.push({ dispose: () => void bridge.close() });

  context.subscriptions.push(
    vscode.commands.registerCommand("pointedit.openPanel", () =>
      createPanel(context, bridge, projects),
    ),
    vscode.commands.registerCommand("pointedit.copyToken", async () => {
      await vscode.env.clipboard.writeText(bridge.token);
      await vscode.window.showInformationMessage(
        `Pointedit bridge on 127.0.0.1:${bridge.port}. Token copied.`,
      );
    }),
  );
}

export function deactivate() {}
