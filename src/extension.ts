import * as vscode from "vscode";
import { PointeditViewProvider } from "./webview/panel";
import { startBridge, type Bridge } from "./bridge/host";
import { createPreview } from "./bridge/preview";
import type {
  ConfigSnapshot,
  ProjectConfig,
} from "./bridge/protocol";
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
  const readAi = async (): Promise<{
    apiKey?: string;
    baseUrl: string;
    model: string;
    backend: AiBackend;
    command: string;
  }> => {
    const ai = vscode.workspace.getConfiguration("pointedit");
    return {
      apiKey: await context.secrets.get("pointedit.apiKey"),
      baseUrl: ai.get<string>("aiBaseUrl", ""),
      model: ai.get<string>("aiModel", ""),
      backend: ai.get<AiBackend>("aiBackend", "auto"),
      command: ai.get<string>("aiCommand", ""),
    };
  };
  let provider: PointeditViewProvider | undefined;
  const statusBar = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    100,
  );
  statusBar.command = "pointedit.openPanel";
  statusBar.text = "$(plug) Bridge: Waiting";
  statusBar.show();
  const bridge: Bridge = await startBridge({
    port: 47611,
    projects,
    sshAllowlist,
    backupDir: context.globalStorageUri.fsPath,
    getAiConfig: readAi,
    getConfig: async (): Promise<ConfigSnapshot> => {
      const ai = await readAi();
      const current = vscode.workspace.getConfiguration("pointedit");
      return {
        projects,
        sshAllowlist: current.get<string[]>("sshAllowlist", []),
        ai: {
          backend: ai.backend,
          baseUrl: ai.baseUrl,
          model: ai.model,
          command: ai.command,
          hasApiKey: Boolean(ai.apiKey?.trim()),
        },
      };
    },
    saveConfig: async (next): Promise<ConfigSnapshot> => {
      const target = vscode.workspace.workspaceFolders?.length
        ? vscode.ConfigurationTarget.Workspace
        : vscode.ConfigurationTarget.Global;
      const current = vscode.workspace.getConfiguration("pointedit");
      await current.update("projects", next.projects, target);
      await current.update("sshAllowlist", next.sshAllowlist, target);
      await current.update("aiBackend", next.ai.backend, target);
      await current.update("aiBaseUrl", next.ai.baseUrl, target);
      await current.update("aiModel", next.ai.model, target);
      await current.update("aiCommand", next.ai.command, target);
      const key = next.ai.apiKey?.trim();
      if (key) await context.secrets.store("pointedit.apiKey", key);
      projects.splice(0, projects.length, ...next.projects);
      sshAllowlist.splice(0, sshAllowlist.length, ...next.sshAllowlist);
      provider?.notifyConfigUpdated(projects);
      const ai = await readAi();
      return {
        projects,
        sshAllowlist,
        ai: {
          backend: ai.backend,
          baseUrl: ai.baseUrl,
          model: ai.model,
          command: ai.command,
          hasApiKey: Boolean(ai.apiKey?.trim()),
        },
      };
    },
    onClientsChanged: (count) => {
      provider?.setChromeConnected(count > 0);
      statusBar.text = `$(plug) Bridge: ${count > 0 ? "Connected" : "Waiting"}`;
    },
    onSections: (sections) => provider?.setSections(sections),
    onSectionSelected: (section) => provider?.selectSection(section),
  });
  context.subscriptions.push({ dispose: () => void bridge.close() });

  statusBar.tooltip = `Pointedit bridge on 127.0.0.1:${bridge.port}`;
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
