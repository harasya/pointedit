import { createChatroom, isChatElement } from "./chatroom";

declare global {
  interface Window {
    __pointeditLoaded?: boolean;
  }
}

const alreadyLoaded = Boolean(window.__pointeditLoaded);
window.__pointeditLoaded = true;

const chatroom = createChatroom((payload) => sendToTab(payload));

const SECTION_SELECTOR = [
  "header",
  "footer",
  "section",
  "main > *",
  '[class*="section"]',
  '[class*="hero"]',
  '[class*="banner"]',
  "body > div",
].join(",");

let active = false;
let layer: HTMLDivElement | null = null;
let pickBox: HTMLDivElement | null = null;
let pickEl: Element | null = null;
let pickSeq = 0;

type Section = {
  id: string;
  selector: string;
  classes: string[];
  tag: string;
  text: string;
  rect: DOMRect;
  htmlSnippet: string;
};

function cssEscape(value: string): string {
  return typeof CSS !== "undefined" && CSS.escape ? CSS.escape(value) : value;
}

function estimateSelector(el: Element): string {
  if (el.id) return `#${cssEscape(el.id)}`;
  const parts: string[] = [];
  let cur: Element | null = el;
  for (let depth = 0; cur && cur !== document.body && depth < 4; depth++) {
    const tag = cur.tagName.toLowerCase();
    const cls = Array.from(cur.classList).filter(Boolean).slice(0, 2);
    let part = cls.length
      ? `${tag}.${cls.map(cssEscape).join(".")}`
      : tag;
    if (cur.id) {
      parts.unshift(`#${cssEscape(cur.id)}`);
      break;
    }
    const parent = cur.parentElement;
    if (!cls.length && parent) {
      const same = Array.from(parent.children).filter(
        (child) => child.tagName === cur?.tagName,
      );
      if (same.length > 1) {
        part += `:nth-of-type(${same.indexOf(cur) + 1})`;
      }
    }
    parts.unshift(part);
    cur = cur.parentElement;
  }
  return parts.join(" > ").slice(0, 480);
}

function collectSections(): Section[] {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const els = Array.from(document.querySelectorAll(SECTION_SELECTOR));
  const seen = new Set<Element>();
  const out: Section[] = [];
  let i = 0;
  for (const el of els) {
    if (seen.has(el) || el === layer || isChatElement(el)) continue;
    seen.add(el);
    const r = el.getBoundingClientRect();
    if (r.width < vw * 0.4 || r.height < vh * 0.05) continue;
    if (r.bottom < 0 || r.top > document.documentElement.scrollHeight) continue;
    out.push({
      id: String(++i),
      selector: estimateSelector(el),
      classes: Array.from(el.classList),
      tag: el.tagName.toLowerCase(),
      text: (el.textContent ?? "").trim().slice(0, 300),
      rect: r,
      htmlSnippet: el.outerHTML.slice(0, 1500),
    });
  }
  return out;
}

let outlineKey = "";

function toInfo(sec: Section) {
  return {
    id: sec.id,
    selector: sec.selector,
    classes: sec.classes,
    tag: sec.tag,
    text: sec.text,
    rect: {
      x: sec.rect.x,
      y: sec.rect.y,
      width: sec.rect.width,
      height: sec.rect.height,
    },
    htmlSnippet: sec.htmlSnippet,
  };
}

function sendOutline(sections: Section[]) {
  const key = active
    ? sections.map((s) => `${s.id}:${s.selector}`).join("|")
    : "";
  if (key === outlineKey) return;
  outlineKey = key;
  sendToTab({
    type: "sections:list",
    url: location.href,
    sections: sections.map(toInfo),
  });
}

function clearPick() {
  pickBox?.remove();
  pickBox = null;
  pickEl = null;
}

function sectionFromElement(el: Element): Section {
  const rect = el.getBoundingClientRect();
  return {
    id: `pick-${++pickSeq}`,
    selector: estimateSelector(el),
    classes: Array.from(el.classList),
    tag: el.tagName.toLowerCase(),
    text: (el.textContent ?? "").trim().slice(0, 300),
    rect,
    htmlSnippet: el.outerHTML.slice(0, 1500),
  };
}

function showPick(el: Element) {
  pickEl = el;
  const sec = sectionFromElement(el);
  if (!pickBox) {
    pickBox = document.createElement("div");
    pickBox.className = "pointedit-hover";
    const badge = document.createElement("button");
    badge.className = "pointedit-badge";
    badge.textContent = "Chat";
    badge.onclick = (event) => {
      event.stopPropagation();
      if (pickEl) chatroom.openChat(sectionFromElement(pickEl));
    };
    pickBox.appendChild(badge);
    document.documentElement.appendChild(pickBox);
  }
  pickBox.style.left = `${sec.rect.left}px`;
  pickBox.style.top = `${sec.rect.top}px`;
  pickBox.style.width = `${sec.rect.width}px`;
  pickBox.style.height = `${sec.rect.height}px`;
  pickBox.title = sec.selector;
}

function render() {
  clearPick();
  if (!active) {
    layer?.remove();
    layer = null;
    sendOutline([]);
    return;
  }
  if (!layer) {
    layer = document.createElement("div");
    layer.className = "pointedit-layer";
    document.documentElement.appendChild(layer);
  }
  layer.replaceChildren();
  const sections = collectSections();
  sendOutline(sections);
  for (const sec of sections) {
    const box = document.createElement("div");
    box.className = "pointedit-box";
    box.style.left = `${sec.rect.left}px`;
    box.style.top = `${sec.rect.top}px`;
    box.style.width = `${sec.rect.width}px`;
    box.style.height = `${sec.rect.height}px`;
    box.title = sec.selector;

    const badge = document.createElement("button");
    badge.className = "pointedit-badge";
    badge.textContent = "Chat";
    badge.onclick = () => chatroom.openChat(sec);
    box.appendChild(badge);
    layer.appendChild(box);
  }
}

function sendToTab(payload: unknown) {
  chrome.runtime.sendMessage({ type: "bridge:send", payload });
}

if (!alreadyLoaded) chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "toggle") {
    active = !active;
    render();
    return;
  }
  if (msg?.type === "chat:reply") chatroom.addReply(msg.text);
  if (msg?.type === "patch:propose") chatroom.addProposal(msg.proposal);
  if (msg?.type === "config:projects") {
    chatroom.setProjects(Array.isArray(msg.projects) ? msg.projects : []);
  }
  if (msg?.type === "error") chatroom.showError(msg.message);
  if (msg?.type === "patch:applied") chatroom.onApplied(msg.files ?? []);
  if (msg?.type === "bridge:status") {
    chatroom.setBridgeStatus({
      connected: Boolean(msg.connected),
      host: typeof msg.host === "string" ? msg.host : undefined,
      port: typeof msg.port === "number" ? msg.port : undefined,
    });
  }
});

chrome.runtime.sendMessage({ type: "bridge:status" }, (reply) => {
  if (chrome.runtime.lastError || !reply) return;
  chatroom.setBridgeStatus({
    connected: Boolean(reply.connected),
    host: typeof reply.host === "string" ? reply.host : undefined,
    port: typeof reply.port === "number" ? reply.port : undefined,
  });
  if (Array.isArray(reply.projects)) chatroom.setProjects(reply.projects);
});

window.addEventListener("scroll", () => active && render(), { passive: true });

document.addEventListener("mousemove", (event) => {
  if (!active) return;
  const hit = document.elementFromPoint(event.clientX, event.clientY);
  if (
    !hit ||
    hit.closest(
      ".pointedit-layer,.pointedit-hover,.pointedit-chat,.pointedit-popover",
    )
  ) {
    return;
  }
  if (hit === document.documentElement || hit === document.body) {
    clearPick();
    return;
  }
  if (hit !== pickEl || !pickBox) showPick(hit);
}, { passive: true });

document.addEventListener("mouseleave", () => {
  if (active) clearPick();
});
