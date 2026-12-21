import * as vscode from "vscode";
import { PointeditViewProvider } from "./webview/panel";
import { startBridge, type Bridge } from "./bridge/host";
import { createPreview } from "./bridge/preview";
import type { ProjectConfig } from "./bridge/protocol";
import type { AiBackend } from "./bridge/ai";

export async function activate(context: vscode.ExtensionContext) {
  const cfg = vscode.workspace.getConfiguration("pointedit");
  const projects = cfg.get<ProjectConfig[]>("projects", []);
  if (projects.length === 0) {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (folder) {
      projects.push({
        id: "workspace",
        urlPattern: "localhost",
        root: folder.uri.fsPath,
      });
    }
  }
  const sshAllowlist = cfg.get<string[]>("sshAllowlist", []);
  let provider: PointeditViewProvider | undefined;
  const bridge: Bridge = await startBridge({
    port: 47611,
    projects,
    sshAllowlist,
    backupDir: context.globalStorageUri.fsPath,
    getAiConfig: async () => {
      const ai = vscode.workspace.getConfiguration("pointedit");
      return {
        apiKey: await context.secrets.get("pointedit.apiKey"),
        baseUrl: ai.get<string>("aiBaseUrl", ""),
        model: ai.get<string>("aiModel", ""),
        backend: ai.get<AiBackend>("aiBackend", "auto"),
        command: ai.get<string>("aiCommand", ""),
      };
    },
    onClientsChanged: (count) => provider?.setChromeConnected(count > 0),
    onSections: (sections) => provider?.setSections(sections),
    onSectionSelected: (section) => provider?.selectSection(section),
  });
  context.subscriptions.push({ dispose: () => void bridge.close() });

  const statusBar = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    100,
  );
  statusBar.command = "pointedit.openPanel";
  statusBar.text = `$(plug) Bridge: Connected`;
  statusBar.tooltip = `Pointedit bridge on 127.0.0.1:${bridge.port}`;
  statusBar.show();
  context.subscriptions.push(statusBar);

  const preview = createPreview({
    desktopWidth: cfg.get<number>("previewWidth", 1440),
    desktopHeight: cfg.get<number>("previewHeight", 900),
  });
  context.subscriptions.push({ dispose: () => preview.close() });
  provider = new PointeditViewProvider(context, bridge, projects, preview);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider("pointedit.view", provider),
    vscode.commands.registerCommand("pointedit.openPanel", () =>
      provider.openPanel(),
    ),
  );
}

export function deactivate() {}
