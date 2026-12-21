import { renderDiff } from "./diff";

export type ChatSection = {
  id: string;
  selector: string;
  classes: string[];
  tag: string;
  text: string;
  htmlSnippet: string;
};

type ChatMode = "edit" | "explain";

type PatchProposal = {
  id?: string;
  explanation: string;
  diff: string;
  files?: string[];
};

export type ChatProject = {
  id: string;
  urlPattern: string;
};

export type ChatBridgeStatus = {
  connected: boolean;
  host?: string;
  port?: number;
};

type SendFn = (payload: unknown) => void;

const POS_KEY = "pointeditChatPos";

export function createChatroom(send: SendFn) {
  let el: HTMLDivElement | null = null;
  let thread: HTMLDivElement | null = null;
  let chip: HTMLSpanElement | null = null;
  let chipRowEl: HTMLDivElement | null = null;
  let input: HTMLTextAreaElement | null = null;
  let sendBtn: HTMLButtonElement | null = null;
  let statusEl: HTMLSpanElement | null = null;
  let modeTabs: HTMLButtonElement[] = [];
  let section: ChatSection | null = null;
  let busy = false;
  let busyEl: HTMLDivElement | null = null;
  let mode: ChatMode = "edit";
  let status: ChatBridgeStatus = { connected: false };
  let pos: { left: number; top: number } | null = null;
  let projects: ChatProject[] = [];
  let projectId = "";
  let projectEl: HTMLSelectElement | null = null;

  function scrollThread() {
    if (thread) thread.scrollTop = thread.scrollHeight;
  }

  function renderStatus() {
    if (!statusEl) return;
    const target = status.host && status.port ? ` ${status.host}:${status.port}` : "";
    statusEl.textContent = status.connected
      ? `Bridge on${target}`
      : "Bridge off";
    statusEl.dataset.state = status.connected ? "on" : "off";
  }

  function setBusy(next: boolean, label?: string) {
    busy = next;
    if (sendBtn) sendBtn.disabled = next;
    if (next) {
      if (!busyEl) {
        busyEl = document.createElement("div");
        busyEl.className = "pointedit-msg pointedit-msg-pending";
        thread?.appendChild(busyEl);
      }
      busyEl.textContent = label ?? "Thinking...";
      scrollThread();
    } else if (busyEl) {
      busyEl.remove();
      busyEl = null;
    }
  }

  function addMessage(className: string, text?: string) {
    const msg = document.createElement("div");
    msg.className = `pointedit-msg ${className}`;
    if (text !== undefined) msg.textContent = text;
    thread?.appendChild(msg);
    scrollThread();
    return msg;
  }

  function addNotice(text: string, isError = false) {
    addMessage(
      `pointedit-msg-notice${isError ? " pointedit-msg-error" : ""}`,
      text,
    );
  }

  function renderMode() {
    for (const tab of modeTabs) {
      const on = tab.dataset.mode === mode;
      tab.classList.toggle("active", on);
      tab.setAttribute("aria-selected", String(on));
    }
  }

  function renderProject() {
    if (!projectEl) return;
    projectEl.replaceChildren();
    const auto = document.createElement("option");
    auto.value = "";
    auto.textContent = "Auto (match URL)";
    projectEl.appendChild(auto);
    for (const project of projects) {
      const opt = document.createElement("option");
      opt.value = project.id;
      opt.textContent = `${project.id} (${project.urlPattern})`;
      projectEl.appendChild(opt);
    }
    if (projectId && !projects.some((p) => p.id === projectId)) projectId = "";
    projectEl.value = projectId;
    projectEl.disabled = projects.length === 0;
  }

  function setProjects(list: ChatProject[]) {
    projects = list.filter(
      (p) =>
        p && typeof p.id === "string" && p.id &&
        typeof p.urlPattern === "string",
    );
    renderProject();
  }

  function renderChip() {
    if (!chip) return;
    chip.textContent = section ? section.selector : "None";
    chip.title = section?.selector ?? "No section selected";
    chip.dataset.empty = section ? "false" : "true";
    if (chipRowEl) chipRowEl.dataset.empty = section ? "false" : "true";
  }

  function clampPos(left: number, top: number) {
    const width = el?.offsetWidth ?? 380;
    const maxX = Math.max(0, window.innerWidth - width);
    const maxY = Math.max(0, window.innerHeight - 48);
    return {
      left: Math.min(Math.max(0, left), maxX),
      top: Math.min(Math.max(0, top), maxY),
    };
  }

  function applyPos() {
    if (!el) return;
    const next = pos ?? {
      left: Math.max(12, window.innerWidth - 396),
      top: Math.max(12, window.innerHeight - 548),
    };
    const clamped = clampPos(next.left, next.top);
    el.style.left = `${clamped.left}px`;
    el.style.top = `${clamped.top}px`;
  }

  function attachDrag(head: HTMLElement, skip: HTMLElement) {
    head.addEventListener("pointerdown", (ev) => {
      if (!el || ev.target === skip || skip.contains(ev.target as Node)) return;
      const rect = el.getBoundingClientRect();
      const offX = ev.clientX - rect.left;
      const offY = ev.clientY - rect.top;
      head.setPointerCapture(ev.pointerId);
      const move = (e: PointerEvent) => {
        pos = clampPos(e.clientX - offX, e.clientY - offY);
        applyPos();
      };
      const end = () => {
        head.removeEventListener("pointermove", move);
        head.removeEventListener("pointerup", end);
        head.removeEventListener("pointercancel", end);
        if (pos) void chrome.storage.local.set({ [POS_KEY]: pos });
      };
      head.addEventListener("pointermove", move);
      head.addEventListener("pointerup", end);
      head.addEventListener("pointercancel", end);
      ev.preventDefault();
    });
  }

  function addProposal(proposal: PatchProposal) {
    setBusy(false);
    const msg = addMessage("pointedit-msg-assistant");
    const head = document.createElement("div");
    head.className = "pointedit-msg-meta";
    const file = proposal.files?.[0];
    head.textContent = file ? `Proposed change — ${file}` : "Proposed change";
    const text = document.createElement("div");
    text.className = "pointedit-msg-text";
    text.textContent = proposal.explanation || "Proposed change";
    msg.append(head, text, renderDiff(proposal.diff));

    const row = document.createElement("div");
    row.className = "pointedit-row";
    if (proposal.id) {
      const approve = document.createElement("button");
      approve.type = "button";
      approve.className = "pointedit-send";
      approve.textContent = "Approve";
      const dismiss = document.createElement("button");
      dismiss.type = "button";
      dismiss.className = "pointedit-close";
      dismiss.textContent = "Reject";
      approve.onclick = () => {
        if (!proposal.id) return;
        approve.disabled = true;
        dismiss.disabled = true;
        approve.textContent = "Applying...";
        setBusy(true, "Applying...");
        send({
          type: "patch:apply",
          request: {
            proposalId: proposal.id,
            projectId: projectId || location.origin,
          },
        });
      };
      dismiss.onclick = () => {
        approve.disabled = true;
        dismiss.disabled = true;
        msg.remove();
        addNotice("Proposal rejected. Nothing was written.");
      };
      row.append(approve, dismiss);
    } else {
      const dismiss = document.createElement("button");
      dismiss.type = "button";
      dismiss.className = "pointedit-close";
      dismiss.textContent = "Dismiss";
      dismiss.onclick = () => msg.remove();
      row.appendChild(dismiss);
    }
    msg.appendChild(row);
    scrollThread();
  }

  function addReply(text: string) {
    setBusy(false);
    const msg = addMessage("pointedit-msg-assistant");
    const head = document.createElement("div");
    head.className = "pointedit-msg-meta";
    head.textContent = "pointedit";
    const body = document.createElement("div");
    body.className = "pointedit-msg-text";
    body.textContent = text;
    msg.append(head, body);
    scrollThread();
  }

  function submit() {
    if (!section || !input || busy) return;
    const prompt = input.value.trim();
    if (!prompt) return;
    input.value = "";
    addMessage("pointedit-msg-user", prompt);
    setBusy(true, "Thinking...");
    send({
      type: "chat:send",
      request: {
        sectionId: section.id,
        selector: section.selector,
        classes: section.classes,
        text: section.text,
        htmlSnippet: section.htmlSnippet,
        prompt,
        projectId: projectId || location.origin,
        mode,
      },
    });
  }

  function createPanel(): HTMLDivElement {
    const panel = document.createElement("div");
    panel.className = "pointedit-chat";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Pointedit chat");

    const head = document.createElement("div");
    head.className = "pointedit-chat-head";
    const title = document.createElement("span");
    title.className = "pointedit-chat-title";
    title.textContent = "Pointedit Chat";
    statusEl = document.createElement("span");
    statusEl.className = "pointedit-chat-status";
    const actions = document.createElement("div");
    actions.className = "pointedit-chat-head-actions";
    const min = document.createElement("button");
    min.type = "button";
    min.className = "pointedit-chat-close";
    min.textContent = "-";
    min.title = "Minimize";
    min.setAttribute("aria-label", "Minimize chat");
    min.onclick = () => {
      panel.classList.toggle("pointedit-min");
      if (panel.classList.contains("pointedit-min")) min.textContent = "+";
      else min.textContent = "-";
      applyPos();
    };
    const gear = document.createElement("button");
    gear.type = "button";
    gear.className = "pointedit-chat-close";
    gear.textContent = "\u2699";
    gear.title = "Settings";
    gear.setAttribute("aria-label", "Open settings");
    gear.onclick = () => {
      chrome.runtime.sendMessage({ type: "open:options" });
    };
    const close = document.createElement("button");
    close.type = "button";
    close.className = "pointedit-chat-close";
    close.textContent = "x";
    close.title = "Close";
    close.setAttribute("aria-label", "Close chat");
    close.onclick = closeChat;
    actions.append(min, gear, close);
    head.append(title, statusEl, actions);
    attachDrag(head, actions);

    const toolbar = document.createElement("div");
    toolbar.className = "pointedit-chat-toolbar";
    const modes = document.createElement("div");
    modes.className = "pointedit-modes";
    modes.setAttribute("role", "tablist");
    modes.setAttribute("aria-label", "Mode");
    for (const item of ["edit", "explain"] as const) {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "pointedit-mode";
      tab.dataset.mode = item;
      tab.setAttribute("role", "tab");
      tab.textContent = item === "edit" ? "Edit" : "Explain";
      tab.onclick = () => {
        mode = item;
        renderMode();
      };
      modeTabs.push(tab);
      modes.appendChild(tab);
    }
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "pointedit-close pointedit-clear";
    clear.textContent = "Clear selection";
    clear.onclick = () => {
      section = null;
      renderChip();
    };
    projectEl = document.createElement("select");
    projectEl.className = "pointedit-project";
    projectEl.setAttribute("aria-label", "Project");
    projectEl.title = "Target project for this tab";
    projectEl.onchange = () => {
      projectId = projectEl?.value ?? "";
    };
    toolbar.append(modes, projectEl, clear);

    chipRowEl = document.createElement("div");
    chipRowEl.className = "pointedit-chat-chip";
    const chipLabel = document.createElement("span");
    chipLabel.className = "pointedit-chip-label";
    chipLabel.textContent = "Section";
    chip = document.createElement("span");
    chip.className = "pointedit-chip-text";
    chipRowEl.append(chipLabel, chip);

    thread = document.createElement("div");
    thread.className = "pointedit-chat-thread";
    thread.setAttribute("aria-live", "polite");

    const composer = document.createElement("div");
    composer.className = "pointedit-chat-composer";
    input = document.createElement("textarea");
    input.className = "pointedit-input";
    input.placeholder = "Describe the change...";
    input.setAttribute("aria-label", "Chat message");
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) {
        ev.preventDefault();
        submit();
      }
    });
    sendBtn = document.createElement("button");
    sendBtn.type = "button";
    sendBtn.className = "pointedit-send";
    sendBtn.textContent = "Send";
    sendBtn.onclick = submit;
    composer.append(input, sendBtn);

    panel.append(head, toolbar, chipRowEl, thread, composer);
    panel.addEventListener("click", (e) => e.stopPropagation());
    document.documentElement.appendChild(panel);
    return panel;
  }

  function closeChat() {
    if (el) el.hidden = true;
  }

  function ensure() {
    if (!el) {
      el = createPanel();
      renderStatus();
      renderMode();
      renderChip();
      renderProject();
      void chrome.storage.local.get(POS_KEY).then((stored) => {
        const saved = stored[POS_KEY] as
          | { left?: unknown; top?: unknown }
          | undefined;
        if (
          saved &&
          typeof saved.left === "number" &&
          typeof saved.top === "number"
        ) {
          pos = { left: saved.left, top: saved.top };
        }
        applyPos();
      });
    }
    return el;
  }

  function openChat(sec: ChatSection) {
    const panel = ensure();
    section = sec;
    renderChip();
    panel.hidden = false;
    panel.classList.remove("pointedit-min");
    applyPos();
    input?.focus();
  }

  function showError(message: string) {
    setBusy(false);
    const panel = ensure();
    panel.hidden = false;
    addNotice(message, true);
  }

  function onApplied(files: string[]) {
    setBusy(false);
    const panel = ensure();
    panel.hidden = false;
    addNotice(`Applied: ${files.join(", ")}`);
  }

  function setBridgeStatus(next: ChatBridgeStatus) {
    status = next;
    renderStatus();
  }

  return {
    openChat,
    showError,
    addReply,
    addProposal,
    onApplied,
    setBridgeStatus,
    setProjects,
  };
}

export function isChatElement(el: Element): boolean {
  return Boolean(el.closest(".pointedit-chat"));
}
