import { randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, type WebSocket } from "ws";
import {
  parseClientMessage,
  type ChatRequest,
  type PatchProposal,
  type ProjectConfig,
  type ServerMessage,
} from "./protocol";
import { findProject, findProjectById } from "./projectRegistry";
import { findCandidateFiles } from "./search";
import { buildPrompt, askAi } from "./ai";
import { applyDiff } from "./writer";

export interface BridgeOptions {
  port?: number;
  projects: ProjectConfig[];
  sshAllowlist: string[];
  backupDir: string;
  onProposal?: (proposal: PatchProposal) => void;
}

export interface Bridge {
  port: number;
  token: string;
  close(): Promise<void>;
  broadcast(msg: ServerMessage): void;
  submitChat(request: ChatRequest): Promise<PatchProposal | string>;
  applyProposal(proposal: PatchProposal, projectId: string): Promise<void>;
}

export function startBridge(opts: BridgeOptions): Promise<Bridge> {
  const token = randomBytes(24).toString("hex");
  const proposals = new Map<string, PatchProposal>();
  const sockets = new Set<WebSocket>();

  const server: Server = createServer((_, res) => {
    res.writeHead(426);
    res.end("Upgrade required");
  });
  const wss = new WebSocketServer({ noServer: true });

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
      ws.on("close", () => sockets.delete(ws));
      ws.on("message", (data) => handle(ws, data.toString()));
      send(ws, { type: "hello", ok: true });
    });
  });

  async function submitChat(
    request: ChatRequest,
  ): Promise<PatchProposal | string> {
    const project =
      findProjectById(opts.projects, request.projectId) ??
      findProject(opts.projects, request.projectId);
    if (!project) return "project not mapped";
    const tokens = [...request.classes, request.selector].filter(Boolean);
    const candidates = await findCandidateFiles(
      project,
      tokens,
      opts.sshAllowlist,
    );
    const prompt = buildPrompt(request, candidates);
    const result = await askAi(prompt, project);
    if (result.kind === "text") return result.text;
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
    proposal: PatchProposal,
    projectId: string,
  ): Promise<void> {
    const stored = proposals.get(proposal.id) ?? proposal;
    const project =
      findProjectById(opts.projects, projectId) ??
      findProject(opts.projects, projectId);
    if (!project) throw new Error("project not mapped");
    const result = await applyDiff(
      project,
      stored.diff,
      opts.sshAllowlist,
      opts.backupDir,
    );
    if (!result.ok) throw new Error(result.error ?? "apply failed");
    broadcast({ type: "patch:applied", files: result.files });
  }

  async function handle(ws: WebSocket, raw: string) {
    const msg = parseClientMessage(raw);
    if (!msg) return send(ws, { type: "error", message: "bad message" });
    try {
      if (msg.type === "ping") return send(ws, { type: "pong" });
      if (msg.type === "section:select") return;
      if (msg.type === "chat:send") {
        const out = await submitChat(msg.request);
        if (typeof out === "string") {
          return send(ws, { type: "error", message: out });
        }
        return send(ws, { type: "patch:propose", proposal: out });
      }
      if (msg.type === "patch:apply") {
        const proposal = proposals.get(msg.request.proposalId);
        if (!proposal) return send(ws, { type: "error", message: "unknown" });
        await applyProposal(proposal, msg.request.projectId);
      }
    } catch (err) {
      send(ws, {
        type: "error",
        message: err instanceof Error ? err.message : "failed",
      });
    }
  }

  return new Promise((resolve) => {
    server.listen(opts.port ?? 0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({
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
      });
    });
  });
}

function send(ws: WebSocket, msg: ServerMessage) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}
