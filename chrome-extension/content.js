"use strict";
(() => {
  // chrome-extension/content.ts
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
  var popover = null;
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
      if (seen.has(el) || el === layer || el === popover) continue;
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
        if (pickEl) openChat(sectionFromElement(pickEl));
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
      closePopover();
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
      badge.onclick = () => openChat(sec);
      box.appendChild(badge);
      layer.appendChild(box);
    }
  }
  function sendToTab(payload) {
    chrome.runtime.sendMessage({ type: "bridge:send", payload });
  }
  function sendPrompt(sec, prompt) {
    chrome.runtime.sendMessage({
      type: "bridge:send",
      payload: {
        type: "chat:send",
        request: {
          sectionId: sec.id,
          selector: sec.selector,
          classes: sec.classes,
          text: sec.text,
          htmlSnippet: sec.htmlSnippet,
          prompt,
          projectId: location.origin,
          mode: "edit"
        }
      }
    });
  }
  function closePopover() {
    popover?.remove();
    popover = null;
  }
  function openChat(sec) {
    closePopover();
    sendToTab({
      type: "section:select",
      url: location.href,
      section: toInfo(sec)
    });
    popover = document.createElement("div");
    popover.className = "pointedit-popover";
    popover.style.left = `${Math.max(8, sec.rect.left + 8)}px`;
    popover.style.top = `${Math.max(8, sec.rect.top + 8)}px`;
    const chip = document.createElement("div");
    chip.className = "pointedit-chip";
    chip.textContent = sec.selector;
    const input = document.createElement("textarea");
    input.className = "pointedit-input";
    input.placeholder = "Describe the change...";
    const row = document.createElement("div");
    row.className = "pointedit-row";
    const send = document.createElement("button");
    send.className = "pointedit-send";
    send.textContent = "Send";
    send.onclick = () => {
      const prompt = input.value.trim();
      if (!prompt) return;
      sendPrompt(sec, prompt);
      closePopover();
    };
    const close = document.createElement("button");
    close.className = "pointedit-close";
    close.textContent = "x";
    close.onclick = closePopover;
    row.append(send, close);
    popover.append(chip, input, row);
    popover.addEventListener("click", (e) => e.stopPropagation());
    document.documentElement.appendChild(popover);
    input.focus();
  }
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "toggle") {
      active = !active;
      render();
      return;
    }
    if (msg?.type === "patch:propose") showResult(msg.proposal);
    if (msg?.type === "error") showResult({ explanation: msg.message, diff: "" });
    if (msg?.type === "patch:applied") {
      showResult({ explanation: "Applied", diff: msg.files.join("\n") });
    }
  });
  function showResult(proposal) {
    closePopover();
    popover = document.createElement("div");
    popover.className = "pointedit-popover";
    popover.style.left = "8px";
    popover.style.top = "8px";
    const chip = document.createElement("div");
    chip.className = "pointedit-chip";
    chip.textContent = proposal.explanation;
    const pre = document.createElement("pre");
    pre.className = "pointedit-input";
    pre.textContent = proposal.diff;
    const row = document.createElement("div");
    row.className = "pointedit-row";
    const close = document.createElement("button");
    close.className = "pointedit-close";
    close.textContent = "Close";
    close.onclick = closePopover;
    row.appendChild(close);
    if (proposal.id) {
      const approve = document.createElement("button");
      approve.className = "pointedit-send";
      approve.textContent = "Approve";
      approve.onclick = () => {
        sendToTab({
          type: "patch:apply",
          request: { proposalId: proposal.id, projectId: location.origin }
        });
        closePopover();
      };
      row.appendChild(approve);
    }
    popover.append(chip, pre, row);
    popover.addEventListener("click", (e) => e.stopPropagation());
    document.documentElement.appendChild(popover);
  }
  window.addEventListener("scroll", () => active && render(), { passive: true });
  document.addEventListener("mousemove", (event) => {
    if (!active) return;
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    if (!hit || hit.closest(".pointedit-layer,.pointedit-hover,.pointedit-popover")) {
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
