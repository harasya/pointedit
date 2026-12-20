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
  function estimateSelector(el) {
    if (el.id) return `#${el.id}`;
    const cls = Array.from(el.classList).filter(Boolean).slice(0, 2);
    const tag = el.tagName.toLowerCase();
    if (cls.length > 0) return `${tag}.${cls.join(".")}`;
    return tag;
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
  function render() {
    if (!active) {
      layer?.remove();
      layer = null;
      closePopover();
      return;
    }
    if (!layer) {
      layer = document.createElement("div");
      layer.className = "pointedit-layer";
      document.documentElement.appendChild(layer);
    }
    layer.replaceChildren();
    for (const sec of collectSections()) {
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
          projectId: location.host,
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
    }
  });
  window.addEventListener("scroll", () => active && render(), { passive: true });
})();
