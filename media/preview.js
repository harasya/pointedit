window.PreviewUI = (() => {
  const stage = document.getElementById("preview-wrap");
  const stageEl = document.getElementById("preview-stage");
  const emptyEl = document.getElementById("preview-empty");
  const outlineWrap = document.getElementById("outline-wrap");
  const outlineEl = document.getElementById("outline");
  const TONES = ["purple", "blue", "green", "amber"];

  let preview = null;
  let sections = [];
  let selected = null;
  let popoverOpen = false;
  let onSelect = () => {};
  let onSend = () => {};
  let onPick = () => {};
  let onClick = () => {};

  function toneFor(sec, index) {
    if (sec.tag === "header") return "purple";
    if (sec.tag === "footer") return "amber";
    return TONES[index % TONES.length];
  }

  function renderPopover() {
    if (!stageEl || !preview || !selected || !popoverOpen) return;
    const pop = document.createElement("div");
    pop.className = "preview-popover";
    const rawTop = ((selected.rect.y + selected.rect.height) / preview.height) * 100 + 0.5;
    const topPct = Math.min(90, Math.max(2, rawTop));
    const leftPct = Math.min(54, Math.max(2, (selected.rect.x / preview.width) * 100));
    pop.style.top = `${topPct}%`;
    pop.style.left = `${leftPct}%`;

    const head = document.createElement("div");
    head.className = "popover-head";
    const sel = document.createElement("span");
    sel.className = "popover-sel";
    const dot = document.createElement("span");
    dot.className = "popover-dot";
    const selText = document.createElement("span");
    selText.textContent = selected.selector;
    sel.append(dot, selText);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "ghost-btn";
    closeBtn.textContent = "×";
    closeBtn.title = "Close";
    closeBtn.onclick = (e) => {
      e.stopPropagation();
      popoverOpen = false;
      renderStage();
    };
    head.append(sel, closeBtn);

    const input = document.createElement("textarea");
    input.className = "popover-input";
    input.placeholder = "Ask about this selection...";
    input.rows = 2;

    const foot = document.createElement("div");
    foot.className = "popover-foot";
    const hint = document.createElement("span");
    hint.className = "hint";
    hint.textContent = "⌘ + Enter to send";
    const sendBtn = document.createElement("button");
    sendBtn.type = "button";
    sendBtn.className = "popover-send";
    sendBtn.textContent = "Send ↵";

    const submit = () => {
      const text = input.value.trim();
      if (!text) return;
      popoverOpen = false;
      renderStage();
      onSend(selected, text);
    };

    sendBtn.onclick = (e) => {
      e.stopPropagation();
      submit();
    };
    input.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        submit();
      } else if (e.key === "Escape") {
        popoverOpen = false;
        renderStage();
      }
    });
    pop.onclick = (e) => e.stopPropagation();
    foot.append(hint, sendBtn);
    pop.append(head, input, foot);
    stageEl.append(pop);
    requestAnimationFrame(() => input.focus());
  }

  function renderStage() {
    if (!stage || !stageEl) return;
    if (emptyEl) emptyEl.hidden = Boolean(preview);
    stage.hidden = !preview;
    stageEl.replaceChildren();
    if (!preview) return;
    stageEl.dataset.viewport = preview.viewport || "desktop";
    const img = document.createElement("img");
    img.className = "preview-img";
    img.src = preview.image;
    img.alt = "Page preview";
    stageEl.append(img);
    const list = sections.slice();
    if (selected && !list.some((sec) => sec.id === selected.id)) {
      list.push(selected);
    }
    list.forEach((sec, idx) => {
      const box = document.createElement("div");
      box.className = "preview-box";
      box.dataset.tone = toneFor(sec, idx);
      if (selected?.id === sec.id) {
        box.classList.add("active");
        for (const pos of ["tl", "tr", "bl", "br"]) {
          const h = document.createElement("span");
          h.className = `handle ${pos}`;
          box.append(h);
        }
      }
      box.title = sec.selector;
      box.style.left = `${(sec.rect.x / preview.width) * 100}%`;
      box.style.top = `${(sec.rect.y / preview.height) * 100}%`;
      box.style.width = `${(sec.rect.width / preview.width) * 100}%`;
      box.style.height = `${(sec.rect.height / preview.height) * 100}%`;

      const tagRow = document.createElement("span");
      tagRow.className = "preview-tags";
      const chip = document.createElement("span");
      chip.className = "preview-chip";
      chip.textContent = sec.selector;
      const badge = document.createElement("button");
      badge.type = "button";
      badge.className = "preview-badge";
      badge.innerHTML =
        '<svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 3.5h11v7.5H6l-3.5 2.5V3.5z"/></svg><span>Chat</span>';
      badge.onclick = (e) => {
        e.stopPropagation();
        popoverOpen = true;
        onSelect(sec);
      };
      tagRow.append(chip, badge);
      box.append(tagRow);
      stageEl.append(box);
    });
    renderPopover();
  }

  function renderOutline() {
    if (!outlineWrap || !outlineEl) return;
    outlineEl.replaceChildren();
    outlineWrap.hidden = sections.length === 0;
    for (const sec of sections) {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "outline-item";
      if (selected?.id === sec.id) item.classList.add("active");
      const name = document.createElement("span");
      name.className = "outline-name";
      name.textContent = sec.selector;
      const hint = document.createElement("span");
      hint.className = "outline-text";
      hint.textContent = sec.text.slice(0, 40);
      item.append(name, hint);
      item.onclick = () => {
        popoverOpen = true;
        onSelect(sec);
      };
      outlineEl.append(item);
    }
  }

  if (stageEl) {
    const setClickCursor = (active) => {
      stageEl.dataset.clickable = active ? "true" : "false";
    };
    const isModifier = (event) => Boolean(event.ctrlKey || event.metaKey);
    window.addEventListener("keydown", (event) => {
      if (event.key === "Control" || event.key === "Meta") setClickCursor(true);
    });
    window.addEventListener("keyup", (event) => {
      if (event.key === "Control" || event.key === "Meta") setClickCursor(false);
    });
    window.addEventListener("blur", () => setClickCursor(false));
    stageEl.addEventListener("mousemove", (event) => {
      setClickCursor(isModifier(event));
    });
    stageEl.addEventListener("mouseleave", () => setClickCursor(false));
    stageEl.addEventListener("click", (event) => {
      if (!preview) return;
      if (event.target instanceof Element && event.target.closest(".preview-popover")) {
        return;
      }
      const img = stageEl.querySelector(".preview-img");
      if (!img) return;
      const rect = img.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = ((event.clientX - rect.left) / rect.width) * preview.width;
      const y = ((event.clientY - rect.top) / rect.height) * preview.height;
      if (x < 0 || y < 0 || x > preview.width || y > preview.height) return;
      if (isModifier(event)) {
        event.preventDefault();
        onClick(x, y);
        return;
      }
      onPick(x, y);
    });
  }

  return {
    init(selectHandler, sendHandler, pickHandler, clickHandler) {
      onSelect = selectHandler;
      onSend = sendHandler || (() => {});
      onPick = pickHandler || (() => {});
      onClick = clickHandler || (() => {});
      renderStage();
      renderOutline();
    },
    openPopover() {
      if (!selected) return;
      popoverOpen = true;
      renderStage();
    },
    setPreview(data) {
      preview = data
        ? {
            image: data.image,
            width: data.width,
            height: data.height,
            viewport: data.viewport || "desktop",
          }
        : null;
      sections = data?.sections ?? [];
      selected = null;
      popoverOpen = false;
      renderStage();
      renderOutline();
    },
    setSections(list) {
      sections = list ?? [];
      renderStage();
      renderOutline();
    },
    setSelected(sec) {
      selected = sec ?? null;
      if (!selected) popoverOpen = false;
      renderStage();
      renderOutline();
    },
  };
})();
