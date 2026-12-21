const DOM_HELPERS = `
  const esc = (v) => (window.CSS && CSS.escape ? CSS.escape(v) : v);
  function selectorFor(el) {
    if (el.id) return "#" + esc(el.id);
    const parts = [];
    let cur = el;
    for (let d = 0; cur && cur.nodeType === 1 && cur !== document.body && d < 8; d++) {
      const tag = cur.tagName.toLowerCase();
      const cls = Array.from(cur.classList).filter(Boolean).slice(0, 3);
      let part = tag;
      if (cls.length) part += "." + cls.map(esc).join(".");
      if (cur.id) {
        parts.unshift("#" + esc(cur.id));
        break;
      }
      const parent = cur.parentElement;
      if (parent) {
        const same = Array.from(parent.children).filter((c) => c.tagName === cur.tagName);
        if (same.length > 1) part += ":nth-of-type(" + (same.indexOf(cur) + 1) + ")";
      }
      parts.unshift(part);
      cur = cur.parentElement;
    }
    return parts.join(" > ").slice(0, 480);
  }
  function scrollInstant(y) {
    const root = document.documentElement;
    const prev = root.style.scrollBehavior;
    root.style.scrollBehavior = "auto";
    window.scrollTo(0, y);
    root.style.scrollBehavior = prev;
  }
  function hitAt(x, y) {
    let hit = document.elementFromPoint(x, y);
    while (hit && hit.shadowRoot) {
      const inner = hit.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === hit) break;
      hit = inner;
    }
    return hit;
  }
  function infoFor(el, id) {
    const r = el.getBoundingClientRect();
    const cls = Array.from(el.classList).filter(Boolean);
    return {
      id: String(id),
      selector: selectorFor(el),
      classes: cls,
      tag: el.tagName.toLowerCase(),
      text: (el.textContent || "").trim().slice(0, 300),
      rect: {
        x: r.x + window.scrollX,
        y: r.top + window.scrollY,
        width: r.width,
        height: r.height,
      },
      htmlSnippet: el.outerHTML.slice(0, 1500),
    };
  }
`;

export const SECTION_SCRIPT = `(() => {
  ${DOM_HELPERS}
  const sel = [
    "header", "footer", "section", "main > *",
    '[class*="section"]', '[class*="hero"]', '[class*="banner"]',
    "body > div",
  ].join(",");
  const vw = innerWidth, vh = innerHeight;
  const nodes = Array.from(document.querySelectorAll(sel));
  let maxBottom = Math.max(
    document.documentElement.scrollHeight,
    document.body ? document.body.scrollHeight : 0,
    vh,
  );
  for (const el of nodes) {
    const r = el.getBoundingClientRect();
    if (r.height > 0) maxBottom = Math.max(maxBottom, r.bottom + scrollY);
  }
  const docHeight = Math.min(Math.ceil(maxBottom), 30000);
  const seen = new Set(), out = [];
  let i = 0;
  for (const el of nodes) {
    if (seen.has(el)) continue;
    seen.add(el);
    const r = el.getBoundingClientRect();
    if (r.width < vw * 0.4 || r.height < vh * 0.05) continue;
    const top = r.top + scrollY;
    const bottom = r.bottom + scrollY;
    if (bottom <= 0 || top >= docHeight) continue;
    out.push(infoFor(el, ++i));
  }
  return JSON.stringify({ height: docHeight, sections: out.slice(0, 50) });
})()`;

export function buildClickPrepScript(x: number, y: number): string {
  const px = Number.isFinite(x) ? Math.max(0, x) : 0;
  const py = Number.isFinite(y) ? Math.max(0, y) : 0;
  return `(() => {
    const prev = window.scrollY;
    const vh = window.innerHeight;
    const max = Math.max(0, document.documentElement.scrollHeight - vh);
    const target = Math.max(0, Math.min(${py} - vh / 2, max));
    const root = document.documentElement;
    const prevBehavior = root.style.scrollBehavior;
    root.style.scrollBehavior = "auto";
    window.scrollTo(0, target);
    const vx = ${px};
    const vy = ${py} - window.scrollY;
    const hit = document.elementFromPoint(vx, vy);
    root.style.scrollBehavior = prevBehavior;
    if (!hit || hit === document.documentElement || hit === document.body) {
      window.scrollTo(0, prev);
      return "null";
    }
    return JSON.stringify({ x: vx, y: vy });
  })()`;
}

export function buildPickScript(x: number, y: number): string {
  const px = Number.isFinite(x) ? Math.max(0, x) : 0;
  const py = Number.isFinite(y) ? Math.max(0, y) : 0;
  return `(() => {
    ${DOM_HELPERS}
    const prev = window.scrollY;
    const vh = window.innerHeight;
    const max = Math.max(0, document.documentElement.scrollHeight - vh);
    const target = Math.max(0, Math.min(${py} - vh / 2, max));
    scrollInstant(target);
    const hit = hitAt(${px}, ${py} - window.scrollY);
    scrollInstant(prev);
    if (!hit || hit === document.documentElement || hit === document.body) {
      return "null";
    }
    return JSON.stringify(infoFor(hit, "pick"));
  })()`;
}
