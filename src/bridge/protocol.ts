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

export function parseProjectConfigs(raw: unknown): ProjectConfig[] | null {
  if (!Array.isArray(raw) || raw.length > 100) return null;
  const out: ProjectConfig[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const o = item as Record<string, unknown>;
    const id = typeof o.id === "string" ? o.id.trim() : "";
    const urlPattern =
      typeof o.urlPattern === "string" ? o.urlPattern.trim() : "";
    const root = typeof o.root === "string" ? o.root.trim() : "";
    if (!id || !urlPattern || !root) return null;
    if (id.length > 200 || urlPattern.length > 200 || root.length > 2000) {
      return null;
    }
    const cfg: ProjectConfig = { id, urlPattern, root };
    if (o.ssh && typeof o.ssh === "object") {
      const s = o.ssh as Record<string, unknown>;
      const host = typeof s.host === "string" ? s.host.trim() : "";
      const path = typeof s.path === "string" ? s.path.trim() : "";
      if (!host || !path || host.length > 200 || path.length > 2000) {
        return null;
      }
      cfg.ssh = { host, path };
    }
    out.push(cfg);
  }
  return out;
}

export type ClientMessage =
  | { type: "section:select"; url: string; section: SectionInfo }
  | { type: "sections:list"; url: string; sections: SectionInfo[] }
  | { type: "chat:send"; request: ChatRequest }
  | { type: "patch:apply"; request: ApplyRequest }
  | { type: "ping" };

export type ServerMessage =
  | { type: "hello"; ok: true }
  | { type: "error"; message: string }
  | { type: "patch:propose"; proposal: PatchProposal }
  | { type: "patch:applied"; files: string[] }
  | { type: "pong" };

const MAX_STRING = 20000;
const MAX_LIST = 100;
const MAX_ITEM = 500;

function str(value: unknown, max = MAX_STRING): string | null {
  if (typeof value !== "string" || value.length > max) return null;
  return value;
}

function strList(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > MAX_LIST) return null;
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || item.length > MAX_ITEM) return null;
    out.push(item);
  }
  return out;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function obj(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function parseSectionInfo(value: unknown): SectionInfo | null {
  const m = obj(value);
  if (!m) return null;
  const rect = obj(m.rect);
  const id = str(m.id);
  const selector = str(m.selector, MAX_ITEM);
  const classes = strList(m.classes);
  const tag = str(m.tag, 100);
  const text = str(m.text);
  const htmlSnippet = str(m.htmlSnippet);
  const x = rect ? num(rect.x) : null;
  const y = rect ? num(rect.y) : null;
  const width = rect ? num(rect.width) : null;
  const height = rect ? num(rect.height) : null;
  if (
    id === null || selector === null || classes === null || tag === null ||
    text === null || htmlSnippet === null || x === null || y === null ||
    width === null || height === null
  ) {
    return null;
  }
  return {
    id,
    selector,
    classes,
    tag,
    text,
    rect: { x, y, width, height },
    htmlSnippet,
  };
}

export function parseChatRequest(value: unknown): ChatRequest | null {
  const m = obj(value);
  if (!m) return null;
  const sectionId = str(m.sectionId);
  const selector = str(m.selector, MAX_ITEM);
  const classes = strList(m.classes);
  const text = str(m.text);
  const htmlSnippet = str(m.htmlSnippet);
  const prompt = str(m.prompt);
  const projectId = str(m.projectId, MAX_ITEM);
  const mode = m.mode === "edit" || m.mode === "explain" ? m.mode : null;
  if (
    sectionId === null || selector === null || classes === null ||
    text === null || htmlSnippet === null || prompt === null ||
    projectId === null || mode === null
  ) {
    return null;
  }
  return {
    sectionId,
    selector,
    classes,
    text,
    htmlSnippet,
    prompt,
    projectId,
    mode,
  };
}

export function parseApplyRequest(value: unknown): ApplyRequest | null {
  const m = obj(value);
  if (!m) return null;
  const proposalId = str(m.proposalId, MAX_ITEM);
  const projectId = str(m.projectId, MAX_ITEM);
  if (proposalId === null || projectId === null) return null;
  return { proposalId, projectId };
}

export function parseClientMessage(raw: string): ClientMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  const msg = obj(data);
  if (!msg) return null;
  switch (msg.type) {
    case "ping":
      return { type: "ping" };
    case "section:select": {
      const url = str(msg.url, MAX_ITEM);
      const section = parseSectionInfo(msg.section);
      return url === null || !section
        ? null
        : { type: "section:select", url, section };
    }
    case "sections:list": {
      const url = str(msg.url, MAX_ITEM);
      if (url === null || !Array.isArray(msg.sections)) return null;
      if (msg.sections.length > 50) return null;
      const sections: SectionInfo[] = [];
      for (const raw of msg.sections) {
        const section = parseSectionInfo(raw);
        if (!section) return null;
        sections.push(section);
      }
      return { type: "sections:list", url, sections };
    }
    case "chat:send": {
      const request = parseChatRequest(msg.request);
      return request ? { type: "chat:send", request } : null;
    }
    case "patch:apply": {
      const request = parseApplyRequest(msg.request);
      return request ? { type: "patch:apply", request } : null;
    }
    default:
      return null;
  }
}
