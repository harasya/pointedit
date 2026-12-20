export interface SectionInfo {
  id: string;
  selector: string;
  classes: string[];
  tag: string;
  text: string;
  rect: { x: number; y: number; width: number; height: number };
  htmlSnippet: string;
}

export interface ChatRequest {
  sectionId: string;
  selector: string;
  classes: string[];
  text: string;
  htmlSnippet: string;
  prompt: string;
  projectId: string;
  mode: "edit" | "explain";
}

export interface PatchProposal {
  id: string;
  diff: string;
  files: string[];
  explanation: string;
  candidates: string[];
}

export interface ApplyRequest {
  proposalId: string;
  projectId: string;
}

export interface ProjectConfig {
  id: string;
  urlPattern: string;
  root: string;
  ssh?: { host: string; path: string };
}

export type ClientMessage =
  | { type: "section:select"; url: string; section: SectionInfo }
  | { type: "chat:send"; request: ChatRequest }
  | { type: "patch:apply"; request: ApplyRequest }
  | { type: "ping" };

export type ServerMessage =
  | { type: "hello"; ok: true }
  | { type: "error"; message: string }
  | { type: "patch:propose"; proposal: PatchProposal }
  | { type: "patch:applied"; files: string[] }
  | { type: "pong" };

export function parseClientMessage(raw: string): ClientMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const msg = data as Record<string, unknown>;
  switch (msg.type) {
    case "ping":
      return { type: "ping" };
    case "section:select":
      if (typeof msg.url !== "string" || !msg.section) return null;
      return {
        type: "section:select",
        url: msg.url,
        section: msg.section as SectionInfo,
      };
    case "chat:send":
      if (!msg.request || typeof msg.request !== "object") return null;
      return { type: "chat:send", request: msg.request as ChatRequest };
    case "patch:apply":
      if (!msg.request || typeof msg.request !== "object") return null;
      return { type: "patch:apply", request: msg.request as ApplyRequest };
    default:
      return null;
  }
}
