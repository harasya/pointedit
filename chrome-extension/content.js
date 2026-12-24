"use strict";
(() => {
  // chrome-extension/diff.ts
  function parseDiffMeta(diffText) {
    let file = "";
    let hunk = "";
    let adds = 0;
    let dels = 0;
    for (const line of diffText.split("\n")) {
      if (line.startsWith("+++ ") && !file) {
        file = line.slice(4).replace(/^b\//, "").trim();
      } else if (line.startsWith("@@") && !hunk) {
        const m = line.match(/@@[^@]+@@/);
        hunk = m ? m[0] : line;
      } else if (line.startsWith("+") && !line.startsWith("+++")) {
        adds++;
      } else if (line.startsWith("-") && !line.startsWith("---")) {
        dels++;
      }
    }
    return { file: file || "proposed patch", hunk, adds, dels };
  }
  function renderDiff(diffText) {
    const wrap = document.createElement("div");
    wrap.className = "pointedit-diff-card";
    const meta = parseDiffMeta(diffText);
    const head = document.createElement("div");
    head.className = "pointedit-diff-head";
    const file = document.createElement("span");
    file.className = "pointedit-diff-file";
    file.textContent = meta.file;
    const hunk = document.createElement("span");
    hunk.className = "pointedit-diff-hunk";
    hunk.textContent = meta.hunk;
    head.append(file, hunk);
    const box = document.createElement("div");
    box.className = "pointedit-diff-body";
    let ln = 1;
    for (const line of diffText.split("\n")) {
      if (/^(diff |index |--- |\+\+\+ )/.test(line)) continue;
      if (line.startsWith("@@")) {
        const m = line.match(/\+(\d+)/);
        if (m) ln = Number.parseInt(m[1], 10);
        continue;
      }
      if (line === "") continue;
      const row = document.createElement("div");
      row.className = "pointedit-diff-row";
      const num = document.createElement("span");
      num.className = "pointedit-diff-ln";
      const code = document.createElement("span");
      code.className = "pointedit-diff-code";
      if (line.startsWith("+")) {
        row.classList.add("add");
        num.textContent = String(ln++);
      } else if (line.startsWith("-")) {
        row.classList.add("del");
        num.textContent = "-";
      } else {
        num.textContent = String(ln++);
      }
      code.textContent = line || " ";
      row.append(num, code);
      box.append(row);
    }
    const foot = document.createElement("div");
    foot.className = "pointedit-diff-foot";
    const adds = document.createElement("span");
    adds.className = "stat-add";
    adds.textContent = `+${meta.adds}`;
    const dels = document.createElement("span");
    dels.className = "stat-del";
    dels.textContent = `-${meta.dels}`;
    foot.append(adds, dels);
    wrap.append(head, box, foot);
    return wrap;
  }

  // chrome-extension/chatroom.ts
  var POS_KEY = "pointeditChatPos";
  function createChatroom(send) {
    let el = null;
    let thread = null;
    let chip = null;
    let chipRowEl = null;
    let input = null;
    let sendBtn = null;
    let statusEl = null;
    let modeTabs = [];
    let section = null;
    let busy = false;
    let busyEl = null;
    let mode = "edit";
    let status = { connected: false };
    let pos = null;
    let projects = [];
    let projectId = "";
    let projectEl = null;
    function scrollThread() {
      if (thread) thread.scrollTop = thread.scrollHeight;
    }
    function renderStatus() {
      if (!statusEl) return;
      const target = status.host && status.port ? ` ${status.host}:${status.port}` : "";
      statusEl.textContent = status.connected ? `Bridge on${target}` : "Bridge off";
      statusEl.dataset.state = status.connected ? "on" : "off";
    }
    function setBusy(next, label) {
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
    function addMessage(className, text) {
      const msg = document.createElement("div");
      msg.className = `pointedit-msg ${className}`;
      if (text !== void 0) msg.textContent = text;
      thread?.appendChild(msg);
      scrollThread();
      return msg;
    }
    function addNotice(text, isError = false) {
      addMessage(
        `pointedit-msg-notice${isError ? " pointedit-msg-error" : ""}`,
        text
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
    function setProjects(list) {
      projects = list.filter(
        (p) => p && typeof p.id === "string" && p.id && typeof p.urlPattern === "string"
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
    function clampPos(left, top) {
      const width = el?.offsetWidth ?? 380;
      const maxX = Math.max(0, window.innerWidth - width);
      const maxY = Math.max(0, window.innerHeight - 48);
      return {
        left: Math.min(Math.max(0, left), maxX),
        top: Math.min(Math.max(0, top), maxY)
      };
    }
    function applyPos() {
      if (!el) return;
      const next = pos ?? {
        left: Math.max(12, window.innerWidth - 396),
        top: Math.max(12, window.innerHeight - 548)
      };
      const clamped = clampPos(next.left, next.top);
      el.style.left = `${clamped.left}px`;
      el.style.top = `${clamped.top}px`;
    }
    function attachDrag(head, skip) {
      head.addEventListener("pointerdown", (ev) => {
        if (!el || ev.target === skip || skip.contains(ev.target)) return;
        const rect = el.getBoundingClientRect();
        const offX = ev.clientX - rect.left;
        const offY = ev.clientY - rect.top;
        head.setPointerCapture(ev.pointerId);
        const move = (e) => {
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
    function addProposal(proposal) {
      setBusy(false);
      const msg = addMessage("pointedit-msg-assistant");
      const head = document.createElement("div");
      head.className = "pointedit-msg-meta";
      const file = proposal.files?.[0];
      head.textContent = file ? `Proposed change \u2014 ${file}` : "Proposed change";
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
              projectId: projectId || location.origin
            }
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
    function addReply(text) {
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
          mode
        }
      });
    }
    function createPanel() {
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
      for (const item of ["edit", "explain"]) {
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
          const saved = stored[POS_KEY];
          if (saved && typeof saved.left === "number" && typeof saved.top === "number") {
            pos = { left: saved.left, top: saved.top };
          }
          applyPos();
        });
      }
      return el;
    }
    function openChat(sec) {
      const panel = ensure();
      section = sec;
      renderChip();
      panel.hidden = false;
      panel.classList.remove("pointedit-min");
      applyPos();
      input?.focus();
    }
    function showError(message) {
      setBusy(false);
      const panel = ensure();
      panel.hidden = false;
      addNotice(message, true);
    }
    function onApplied(files) {
      setBusy(false);
      const panel = ensure();
      panel.hidden = false;
      addNotice(`Applied: ${files.join(", ")}`);
    }
    function setBridgeStatus(next) {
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
      setProjects
    };
  }
  function isChatElement(el) {
    return Boolean(el.closest(".pointedit-chat"));
  }

  // chrome-extension/content.ts
  var alreadyLoaded = Boolean(window.__pointeditLoaded);
  window.__pointeditLoaded = true;
  var chatroom = createChatroom((payload) => sendToTab(payload));
  var SECTION_SELECTOR = [
    "header",
    "footer",
    "section",
    "main > *",
    '[class*="section"]',
    '[class*="hero"]',
    '[class*="banner"]',
    "body > div"
  ].join(",");
  var active = false;
  var layer = null;
  var pickBox = null;
  var pickEl = null;
  var pickSeq = 0;
  function cssEscape(value) {
    return typeof CSS !== "undefined" && CSS.escape ? CSS.escape(value) : value;
  }
  function estimateSelector(el) {
    if (el.id) return `#${cssEscape(el.id)}`;
    const parts = [];
    let cur = el;
    for (let depth = 0; cur && cur !== document.body && depth < 4; depth++) {
      const tag = cur.tagName.toLowerCase();
      const cls = Array.from(cur.classList).filter(Boolean).slice(0, 2);
      let part = cls.length ? `${tag}.${cls.map(cssEscape).join(".")}` : tag;
      if (cur.id) {
        parts.unshift(`#${cssEscape(cur.id)}`);
        break;
      }
      const parent = cur.parentElement;
      if (!cls.length && parent) {
        const same = Array.from(parent.children).filter(
          (child) => child.tagName === cur?.tagName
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
  function collectSections() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const els = Array.from(document.querySelectorAll(SECTION_SELECTOR));
    const seen = /* @__PURE__ */ new Set();
    const out = [];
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
        htmlSnippet: el.outerHTML.slice(0, 1500)
      });
    }
    return out;
  }
  var outlineKey = "";
  function toInfo(sec) {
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
        height: sec.rect.height
      },
      htmlSnippet: sec.htmlSnippet
    };
  }
  function sendOutline(sections) {
    const key = active ? sections.map((s) => `${s.id}:${s.selector}`).join("|") : "";
    if (key === outlineKey) return;
    outlineKey = key;
    sendToTab({
      type: "sections:list",
      url: location.href,
      sections: sections.map(toInfo)
    });
  }
  function clearPick() {
    pickBox?.remove();
    pickBox = null;
    pickEl = null;
  }
  function sectionFromElement(el) {
    const rect = el.getBoundingClientRect();
    return {
      id: `pick-${++pickSeq}`,
      selector: estimateSelector(el),
      classes: Array.from(el.classList),
      tag: el.tagName.toLowerCase(),
      text: (el.textContent ?? "").trim().slice(0, 300),
      rect,
      htmlSnippet: el.outerHTML.slice(0, 1500)
    };
  }
  function showPick(el) {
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
  function sendToTab(payload) {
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
        host: typeof msg.host === "string" ? msg.host : void 0,
        port: typeof msg.port === "number" ? msg.port : void 0
      });
    }
  });
  chrome.runtime.sendMessage({ type: "bridge:status" }, (reply) => {
    if (chrome.runtime.lastError || !reply) return;
    chatroom.setBridgeStatus({
      connected: Boolean(reply.connected),
      host: typeof reply.host === "string" ? reply.host : void 0,
      port: typeof reply.port === "number" ? reply.port : void 0
    });
    if (Array.isArray(reply.projects)) chatroom.setProjects(reply.projects);
  });
  window.addEventListener("scroll", () => active && render(), { passive: true });
  document.addEventListener("mousemove", (event) => {
    if (!active) return;
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    if (!hit || hit.closest(
      ".pointedit-layer,.pointedit-hover,.pointedit-chat,.pointedit-popover"
    )) {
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
})();
