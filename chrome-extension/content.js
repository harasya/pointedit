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
      if (seen.has(el) || el === layer) continue;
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
  function openChat(sec) {
    const prompt = window.prompt(`Instruction for ${sec.selector}`);
    if (!prompt) return;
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
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "toggle") {
      active = !active;
      render();
    }
  });
  window.addEventListener("scroll", () => active && render(), { passive: true });
})();
