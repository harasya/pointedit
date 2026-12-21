import { randomBytes } from "node:crypto";
import * as vscode from "vscode";
import type { Bridge } from "../bridge/host";
import { checkLocalUrl, type Preview, type ViewportMode } from "../bridge/preview";
import { resolveProject } from "../bridge/projectRegistry";
import {
  parseApplyRequest,
  parseChatRequest,
  parseProjectConfigs,
  type ProjectConfig,
  type SectionInfo,
} from "../bridge/protocol";
import { renderPanelHtml, renderSidebarHtml } from "./html";

const AI_BACKENDS = new Set([
  "auto",
  "http",
  "opencode",
  "antigravity",
  "codex",
  "custom",
]);

interface WebviewMessage {
  type?: string;
  request?: unknown;
  url?: string;
  viewport?: ViewportMode;
  x?: number;
  y?: number;
  projects?: unknown;
  section?: unknown;
  text?: string;
  ai?: {
    apiKey?: string;
    baseUrl?: string;
    model?: string;
    backend?: string;
    command?: string;
  };
}

export class PointeditViewProvider implements vscode.WebviewViewProvider {
  private panel: vscode.WebviewPanel | undefined;
  private sidebarView: vscode.WebviewView | undefined;
  private chromeConnected = false;
  private autoOpened = false;
  private previewUrl = "";
  private previewViewport: ViewportMode = "desktop";
  private pendingChats: object[] = [];
  private lastPreview:
    | { url?: string; projectId?: string; sections?: SectionInfo[] }
    | undefined;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly bridge: Bridge | undefined,
    private readonly projects: ProjectConfig[],
    private readonly preview: Preview,
  ) {}

  setChromeConnected(connected: boolean): void {
    this.chromeConnected = connected;
    this.broadcast({ type: "bridge:status", chromeConnected: connected });
  }

  setChromiumRunning(running: boolean): void {
    this.broadcast({ type: "preview:status", chromiumRunning: running });
  }

  setSections(sections: SectionInfo[]): void {
    this.broadcast({ type: "sections:update", sections });
  }

  selectSection(section: SectionInfo): void {
    this.openPanel();
    this.post(this.sidebarView?.webview, { type: "section:selected", section });
  }

  notifyConfigUpdated(projects: ProjectConfig[]): void {
    this.broadcast({ type: "config:updated", projects });
  }

  private post(webview: vscode.Webview | undefined, msg: object): void {
    void webview?.postMessage(msg);
  }

  private broadcast(msg: object): void {
    this.post(this.panel?.webview, msg);
    this.post(this.sidebarView?.webview, msg);
  }

  private emitPreview(msg: Record<string, unknown>): void {
    const url = typeof msg.url === "string" ? msg.url : undefined;
    const projectId =
      typeof msg.projectId === "string" ? msg.projectId : undefined;
    const sections = Array.isArray(msg.sections)
      ? (msg.sections as SectionInfo[])
      : [];
    this.lastPreview = { url, projectId, sections };
    this.post(this.panel?.webview, msg);
    this.post(this.sidebarView?.webview, {
      type: "preview:update",
      ...this.lastPreview,
    });
  }

  openPanel(): void {
    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.Active);
      return;
    }
    const media = this.mediaRoot();
    const panel = vscode.window.createWebviewPanel(
      "pointedit.panel",
      "Pointedit",
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [media],
      },
    );
    this.panel = panel;
    panel.onDidDispose(() => {
      if (this.panel === panel) this.panel = undefined;
    });
    void this.mount(panel.webview);
    this.startPreview();
  }

  private startPreview(): void {
    if (this.preview.isRunning()) return;
    void this.preview.start().then(
      () => this.setChromiumRunning(this.preview.isRunning()),
      () => {},
    );
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.sidebarView = view;
    const nonce = randomBytes(16).toString("base64");
    const asset = this.assetFor(view.webview);
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.mediaRoot()],
    };
    view.webview.html = renderSidebarHtml({
      script: asset("chat.js"),
      style: asset("style.css"),
      logo: asset("logo.svg"),
      nonce,
      projects: this.projects,
      cspSource: view.webview.cspSource,
    });
    view.webview.onDidReceiveMessage(async (raw: unknown) => {
      await this.handleMessage(view.webview, raw);
    });
    view.onDidDispose(() => {
      if (this.sidebarView === view) this.sidebarView = undefined;
    });
    if (this.lastPreview) {
      this.post(view.webview, {
        type: "preview:update",
        ...this.lastPreview,
      });
    }
    for (const pending of this.pendingChats.splice(0)) {
      this.post(view.webview, pending);
    }
    if (!this.autoOpened) {
      this.autoOpened = true;
      this.openPanel();
    }
  }

  private mediaRoot(): vscode.Uri {
    return vscode.Uri.joinPath(this.context.extensionUri, "media");
  }

  private assetFor(webview: vscode.Webview): (name: string) => string {
    const media = this.mediaRoot();
    const cacheKey = Date.now().toString(36);
    return (name: string) =>
      webview
        .asWebviewUri(vscode.Uri.joinPath(media, name))
        .with({ query: `v=${cacheKey}` })
        .toString();
  }

  private async mount(webview: vscode.Webview): Promise<void> {
    const nonce = randomBytes(16).toString("base64");
    const asset = this.assetFor(webview);
    const cfg = vscode.workspace.getConfiguration("pointedit");
    webview.html = renderPanelHtml({
      script: asset("panel.js"),
      previewScript: asset("preview.js"),
      style: asset("style.css"),
      logo: asset("logo.svg"),
      nonce,
      projects: this.projects,
      cspSource: webview.cspSource,
      port: this.bridge?.port ?? 0,
      chromeConnected: this.chromeConnected,
      chromiumRunning: this.preview.isRunning(),
      aiBaseUrl: cfg.get<string>("aiBaseUrl", ""),
      aiModel: cfg.get<string>("aiModel", ""),
      aiBackend: cfg.get<string>("aiBackend", "auto"),
      aiCommand: cfg.get<string>("aiCommand", ""),
      hasApiKey: Boolean(await this.context.secrets.get("pointedit.apiKey")),
    });
    webview.onDidReceiveMessage(async (raw: unknown) => {
      await this.handleMessage(webview, raw);
    });
  }

  private async handleMessage(
    webview: vscode.Webview,
    raw: unknown,
  ): Promise<void> {
    if (!this.bridge || !raw || typeof raw !== "object") return;
    const msg = raw as WebviewMessage;
    try {
      if (msg.type === "preview:open") {
        const raw = typeof msg.url === "string" ? msg.url.trim() : "";
        const url = checkLocalUrl(raw, this.projects).href;
        const project = resolveProject(this.projects, url);
        if (!project) throw new Error("no project mapped for this url");
        const viewport: ViewportMode =
          msg.viewport === "mobile"
            ? "mobile"
            : msg.viewport === "tablet"
              ? "tablet"
              : "desktop";
        this.previewUrl = url;
        this.previewViewport = viewport;
        const out = await this.preview.open(url, viewport, this.projects);
        if (out.url) this.previewUrl = out.url;
        this.emitPreview({
          type: "preview:update",
          ...out,
          url: this.previewUrl,
          viewport,
          projectId: resolveProject(this.projects, this.previewUrl)?.id ?? project.id,
          chromiumRunning: this.preview.isRunning(),
        });
      }
      if (msg.type === "preview:click" || msg.type === "preview:pick") {
        const x = typeof msg.x === "number" ? msg.x : NaN;
        const y = typeof msg.y === "number" ? msg.y : NaN;
        const out = msg.type === "preview:click" ? await this.preview.click(x, y) : null;
        if (out) {
          if (out.url) this.previewUrl = out.url;
          const project = resolveProject(this.projects, this.previewUrl);
          this.emitPreview({
            type: "preview:update",
            ...out,
            url: this.previewUrl,
            viewport: this.previewViewport,
            projectId: project?.id,
            chromiumRunning: this.preview.isRunning(),
          });
        } else if (msg.type === "preview:click") {
          await webview.postMessage({
            type: "error",
            message: "no clickable element at point",
          });
        } else {
          const section = await this.preview.pick(x, y);
          await webview.postMessage({ type: "preview:picked", section });
          this.post(this.sidebarView?.webview, {
            type: "section:selected",
            section,
          });
        }
      }
      if (msg.type === "project:selected") {
        const url = typeof msg.url === "string" ? msg.url : "";
        if (url) this.post(this.panel?.webview, { type: "project:selected", url });
      }
      if (msg.type === "preview:prompt") {
        const pending = {
          type: "chat:prompt",
          section: msg.section ?? null,
          text: typeof msg.text === "string" ? msg.text : "",
        };
        if (this.sidebarView) {
          this.post(this.sidebarView.webview, pending);
        } else {
          this.pendingChats.push(pending);
          void vscode.commands.executeCommand("pointedit.view.focus");
        }
      }
      if (msg.type === "chat:send") {
        const request = parseChatRequest(msg.request);
        if (!request) return;
        const out = await this.bridge.submitChat(request);
        if ("text" in out) {
          await webview.postMessage({ type: "chat:reply", text: out.text });
        } else {
          await webview.postMessage({ type: "patch:propose", proposal: out });
        }
      }
      if (msg.type === "patch:apply") {
        const request = parseApplyRequest(msg.request);
        if (!request) return;
        const files = await this.bridge.applyProposal(
          request.proposalId,
          request.projectId,
        );
        this.broadcast({ type: "patch:applied", files });
        const out = await this.preview.reload();
        if (out) {
          if (out.url) this.previewUrl = out.url;
          const project = resolveProject(this.projects, this.previewUrl);
          this.emitPreview({
            type: "preview:update",
            ...out,
            url: this.previewUrl,
            viewport: this.previewViewport,
            projectId: project?.id,
            chromiumRunning: this.preview.isRunning(),
          });
        }
      }
      if (msg.type === "preview:reload") {
        const out = await this.preview.reload();
        if (out) {
          if (out.url) this.previewUrl = out.url;
          const project = resolveProject(this.projects, this.previewUrl);
          this.emitPreview({
            type: "preview:update",
            ...out,
            url: this.previewUrl,
            viewport: this.previewViewport,
            projectId: project?.id,
            chromiumRunning: this.preview.isRunning(),
          });
        }
      }
      if (msg.type === "config:save") {
        const projects = parseProjectConfigs(msg.projects);
        if (!projects) throw new Error("invalid project config");
        const target = vscode.workspace.workspaceFolders?.length
          ? vscode.ConfigurationTarget.Workspace
          : vscode.ConfigurationTarget.Global;
        const cfg = vscode.workspace.getConfiguration("pointedit");
        await cfg.update("projects", projects, target);
        const ai = msg.ai;
        if (ai) {
          const backend = AI_BACKENDS.has(ai.backend ?? "")
            ? (ai.backend as string)
            : "auto";
          const apiKey = typeof ai.apiKey === "string" ? ai.apiKey.trim() : "";
          if (apiKey) await this.context.secrets.store("pointedit.apiKey", apiKey);
          await cfg.update("aiBaseUrl", (ai.baseUrl ?? "").trim(), target);
          await cfg.update("aiModel", (ai.model ?? "").trim(), target);
          await cfg.update("aiBackend", backend, target);
          await cfg.update("aiCommand", (ai.command ?? "").trim(), target);
        }
        this.projects.splice(0, this.projects.length, ...projects);
        this.broadcast({ type: "config:updated", projects });
      }
    } catch (err) {
      await webview.postMessage({
        type: "error",
        message: err instanceof Error ? err.message : "failed",
      });
    }
  }
}

