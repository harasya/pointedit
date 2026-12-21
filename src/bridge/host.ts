import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import type { Duplex } from "node:stream";
import { WebSocketServer, type WebSocket } from "ws";
import {
  parseClientMessage,
  type ChatRequest,
  type ConfigSaveRequest,
  type ConfigSnapshot,
  type PatchProposal,
  type ProjectConfig,
  type SectionInfo,
  type ServerMessage,
} from "./protocol";
import { resolveProject } from "./projectRegistry";
import { findCandidateFiles } from "./search";
import { buildPrompt, askAi, type AiConfig, type FileSnippet } from "./ai";
import { applyDiff, isInsideRoot } from "./writer";

const MAX_PAYLOAD = 1024 * 1024;

export interface BridgeOptions {
  port?: number;
  projects: ProjectConfig[];
  sshAllowlist: string[];
  backupDir: string;
  getAiConfig?: () => Promise<AiConfig> | AiConfig;
  getConfig?: () => Promise<ConfigSnapshot> | ConfigSnapshot;
  saveConfig?: (
    config: ConfigSaveRequest,
  ) => Promise<ConfigSnapshot> | ConfigSnapshot;
  onProposal?: (proposal: PatchProposal) => void;
  onClientsChanged?: (count: number) => void;
  onSections?: (sections: SectionInfo[]) => void;
  onSectionSelected?: (section: SectionInfo) => void;
}

export interface Bridge {
  port: number;
  token: string;
  close(): Promise<void>;
  broadcast(msg: ServerMessage): void;
  submitChat(request: ChatRequest): Promise<PatchProposal | { text: string }>;
  applyProposal(proposalId: string, projectId: string): Promise<string[]>;
}

const PORT_RETRIES = 10;

async function listen(server: Server, startPort: number): Promise<void> {
  const attempts = startPort ? PORT_RETRIES : 1;
  for (let i = 0; i < attempts; i++) {
    try {
      await new Promise<void>((resolve, reject) => {
        const onError = (err: NodeJS.ErrnoException) => {
          server.off("listening", onListening);
          reject(err);
        };
        const onListening = () => {
          server.off("error", onError);
          resolve();
        };
        server.once("error", onError);
        server.once("listening", onListening);
        server.listen(startPort + i, "127.0.0.1");
      });
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "EADDRINUSE" || i === attempts - 1) throw err;
    }
  }
}

export async function startBridge(opts: BridgeOptions): Promise<Bridge> {
  const token = randomBytes(24).toString("hex");
  const proposals = new Map<string, PatchProposal>();
  const sockets = new Set<WebSocket>();

  const server: Server = createServer((req, res) => {
    if (req.method === "GET" && req.url === "/handshake") {
      const origin = req.headers.origin ?? "";
      const fromExtension = /^chrome-extension:\/\//.test(origin);
      // MV3 service-worker fetches carry no Origin; a browser page cannot read
      // the body without Access-Control-Allow-Origin, so omit it there.
      if (origin && !fromExtension) {
        res.writeHead(403);
        res.end();
        return;
      }
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      };
      if (fromExtension) headers["Access-Control-Allow-Origin"] = origin;
      res.writeHead(200, headers);
      res.end(JSON.stringify({ token }));
      return;
    }
    res.writeHead(426);
    res.end("Upgrade required");
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD });

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (url.searchParams.get("token") !== token) {
      socket.destroy();
      return;
    }
    const origin = req.headers.origin;
    if (origin && !/^vscode-webview:\/\/|^chrome-extension:\/\//.test(origin)) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket as Duplex, head, (ws) => {
      sockets.add(ws);
      opts.onClientsChanged?.(sockets.size);
      ws.on("close", () => {
        sockets.delete(ws);
        opts.onClientsChanged?.(sockets.size);
      });
      ws.on("message", (data) => handle(ws, data.toString()));
      send(ws, { type: "hello", ok: true });
    });
  });

  async function submitChat(
    request: ChatRequest,
  ): Promise<PatchProposal | { text: string }> {
    const project = resolveProject(opts.projects, request.projectId);
    if (!project) throw new Error("project not mapped");
    const textHint = request.text.trim().split(/\n+/)[0]?.slice(0, 32).trim();
    const generic = new Set(["flex", "grid", "block", "hidden", "relative", "absolute", "group"]);
    const specificClasses = request.classes.filter((c) => !generic.has(c));
    const tokens = [
      ...(textHint && textHint.length >= 4 ? [textHint] : []),
      ...specificClasses,
      request.selector,
      ...request.classes,
    ].filter(Boolean);
    const candidates = await findCandidateFiles(
      project,
      tokens,
      opts.sshAllowlist,
    );
    const snippets = await readCandidateSnippets(project, candidates);
    const prompt = buildPrompt(request, candidates, snippets);
    const result = await askAi(
      prompt,
      project,
      await opts.getAiConfig?.(),
      request.mode,
    );
    if (result.kind === "text") return { text: result.text };
    const proposal: PatchProposal = {
      id: randomBytes(6).toString("hex"),
      diff: result.diff,
      files: candidates,
      explanation: result.explanation,
      candidates,
    };
    proposals.set(proposal.id, proposal);
    opts.onProposal?.(proposal);
    return proposal;
  }

  function broadcast(msg: ServerMessage) {
    for (const s of sockets) send(s, msg);
  }

  async function applyProposal(
    proposalId: string,
    projectId: string,
  ): Promise<string[]> {
    const stored = proposals.get(proposalId);
    if (!stored) throw new Error("unknown proposal");
    const project = resolveProject(opts.projects, projectId);
    if (!project) throw new Error("project not mapped");
    const result = await applyDiff(
      project,
      stored.diff,
      opts.sshAllowlist,
      opts.backupDir,
    );
    if (!result.ok) throw new Error(result.error ?? "apply failed");
    proposals.delete(proposalId);
    broadcast({ type: "patch:applied", files: result.files });
    return result.files;
  }

  async function handle(ws: WebSocket, raw: string) {
    const msg = parseClientMessage(raw);
    if (!msg) return send(ws, { type: "error", message: "bad message" });
    try {
      if (msg.type === "ping") return send(ws, { type: "pong" });
      if (msg.type === "section:select") {
        opts.onSectionSelected?.(msg.section);
        return;
      }
      if (msg.type === "sections:list") {
        opts.onSections?.(msg.sections);
        return;
      }
      if (msg.type === "chat:send") {
        const out = await submitChat(msg.request);
        if ("text" in out) {
          return send(ws, { type: "chat:reply", text: out.text });
        }
        return send(ws, { type: "patch:propose", proposal: out });
      }
      if (msg.type === "config:get") {
        if (!opts.getConfig) throw new Error("settings unavailable");
        const config = await opts.getConfig();
        return send(ws, { type: "config:data", config });
      }
      if (msg.type === "config:save") {
        if (!opts.saveConfig) throw new Error("settings are read-only here");
        const config = await opts.saveConfig(msg.config);
        opts.projects.splice(0, opts.projects.length, ...config.projects);
        return broadcast({ type: "config:data", config });
      }
      if (msg.type === "patch:apply") {
        await applyProposal(msg.request.proposalId, msg.request.projectId);
      }
    } catch (err) {
      send(ws, {
        type: "error",
        message: err instanceof Error ? err.message : "failed",
      });
    }
  }

  await listen(server, opts.port ?? 0);
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  return {
    port,
    token,
    close: () =>
      new Promise<void>((res) => {
        for (const s of sockets) s.terminate();
        wss.close();
        server.close(() => res());
      }),
    broadcast,
    submitChat,
    applyProposal,
  };
}

function send(ws: WebSocket, msg: ServerMessage) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

async function readCandidateSnippets(
  project: ProjectConfig,
  candidates: string[],
): Promise<FileSnippet[]> {
  if (project.ssh) return [];
  const out: FileSnippet[] = [];
  for (const file of candidates.slice(0, 3)) {
    if (!isInsideRoot(project.root, file)) continue;
    const raw = await readFile(join(project.root, file), "utf8").catch(
      () => null,
    );
    if (!raw) continue;
    const numbered = raw
      .split("\n")
      .slice(0, 220)
      .join("\n")
      .slice(0, 12000);
    out.push({ file, content: numbered });
  }
  return out;
}
