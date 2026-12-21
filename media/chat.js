const vscode = acquireVsCodeApi();
const root = document.getElementById("app");
let projects = JSON.parse(root?.dataset.projects || "[]");
const projectEl = document.getElementById("project");
const modeEl = document.getElementById("mode");
const modeTabs = Array.from(document.querySelectorAll(".mode-tab"));
let mode = "edit";
const promptEl = document.getElementById("prompt");
const sendEl = document.getElementById("send");
const emptyEl = document.getElementById("empty");
const resultEl = document.getElementById("result");
const clearSecEl = document.getElementById("clear-section");
const composerSelEl = document.getElementById("composer-selector");
const outlineWrap = document.getElementById("outline-wrap");
const outlineEl = document.getElementById("outline");
const logoUrl = root?.dataset.logo || "";

const state = {
  sections: [],
  section: null,
  lastProjectId: "",
  currentUrl: "",
  loading: false,
  thread: [],
  pending: null,
  applied: null,
  reply: null,
  error: null,
};

function post(type, payload) {
  vscode.postMessage({ type, ...payload });
}

function renderProjects() {
  const previous = state.lastProjectId || projectEl.value;
  projectEl.replaceChildren();
  for (const project of projects) {
    const option = document.createElement("option");
    option.value = project.id;
    option.textContent = `${project.id} (${project.urlPattern})`;
    projectEl.append(option);
  }
  if (projects.some((p) => p.id === previous)) projectEl.value = previous;
  const hasProjects = projects.length > 0;
  emptyEl.hidden = hasProjects;
  projectEl.disabled = !hasProjects;
  modeTabs.forEach((tab) => { tab.disabled = !hasProjects; });
  promptEl.disabled = !hasProjects;
  updateSendState();
}

function updateSendState() {
  const ready = projects.length > 0 && !state.loading;
  sendEl.disabled = !ready;
  sendEl.title = state.loading ? "Sending..." : "Send message";
}

function setMode(next) {
  mode = next === "explain" ? "explain" : "edit";
  modeTabs.forEach((tab) => {
    const active = tab.dataset.mode === mode;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
  });
}

modeTabs.forEach((tab, idx) => {
  tab.tabIndex = tab.classList.contains("active") ? 0 : -1;
  tab.addEventListener("click", () => setMode(tab.dataset.mode || "edit"));
  tab.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const dir = event.key === "ArrowRight" ? 1 : -1;
    const next = modeTabs[(idx + dir + modeTabs.length) % modeTabs.length];
    setMode(next.dataset.mode || "edit");
    next.focus();
  });
});

function setSection(section) {
  state.section = section ?? null;
  const sec = state.section;
  if (composerSelEl) {
    composerSelEl.textContent = sec ? sec.selector : "";
    composerSelEl.title = sec ? sec.selector : "";
  }
  if (clearSecEl) clearSecEl.hidden = !sec;
  renderOutline();
}

function renderOutline() {
  if (!outlineWrap || !outlineEl) return;
  outlineEl.replaceChildren();
  outlineWrap.hidden = state.sections.length === 0;
  for (const sec of state.sections) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "outline-item";
    if (state.section?.id === sec.id) item.classList.add("active");
    const name = document.createElement("span");
    name.className = "outline-name";
    name.textContent = sec.selector;
    const hint = document.createElement("span");
    hint.className = "outline-text";
    hint.textContent = sec.text.slice(0, 40);
    item.append(name, hint);
    item.onclick = () => setSection(sec);
    outlineEl.append(item);
  }
}

function parseDiffMeta(diffText) {
  let file = "";
  let hunk = "";
  let adds = 0;
  let dels = 0;
  for (const line of diffText.split("\n")) {
    if (line.startsWith("+++ ")) {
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
  wrap.className = "diff-card";
  const meta = parseDiffMeta(diffText);
  const head = document.createElement("div");
  head.className = "diff-head";
  const fileEl = document.createElement("span");
  fileEl.className = "diff-file";
  fileEl.textContent = meta.file;
  const hunkEl = document.createElement("span");
  hunkEl.className = "diff-hunk-badge";
  hunkEl.textContent = meta.hunk;
  head.append(fileEl, hunkEl);

  const box = document.createElement("div");
  box.className = "diff";
  let ln = 1;
  for (const line of diffText.split("\n")) {
    if (/^(diff |index |--- |\+\+\+ )/.test(line)) continue;
    if (line.startsWith("@@")) {
      const m = line.match(/\+(\d+)/);
      if (m) ln = Number.parseInt(m[1], 10);
      continue;
    }
    const row = document.createElement("div");
    row.className = "diff-row";
    const num = document.createElement("span");
    num.className = "diff-ln";
    const code = document.createElement("span");
    code.className = "diff-code";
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
  foot.className = "diff-foot";
  const counts = document.createElement("span");
  counts.className = "diff-counts";
  counts.innerHTML = `<span class="stat-add">&#9679; ${meta.adds} insertion${meta.adds === 1 ? "" : "s"}</span><span class="stat-del">&#9679; ${meta.dels} deletion${meta.dels === 1 ? "" : "s"}</span>`;
  const previewTag = document.createElement("span");
  previewTag.textContent = "Diff ready";
  foot.append(counts, previewTag);

  wrap.append(head, box, foot);
  return { wrap, file: meta.file };
}

function renderProposal(proposal) {
  const card = document.createElement("article");
  card.className = "msg-bot";
  const botHead = document.createElement("div");
  botHead.className = "bot-head";
  botHead.innerHTML =
    '<svg class="sparkle-icon" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M8 1l1.5 4.5L14 7l-4.5 1.5L8 13l-1.5-4.5L2 7l4.5-1.5L8 1z"/></svg><span class="bot-name">pointedit</span><span class="bot-meta">AI &middot; just now</span>';
  const text = document.createElement("p");
  text.className = "proposal-text";
  text.textContent = proposal.explanation || "Proposed change";
  const { wrap: diffCard, file } = renderDiff(proposal.diff);

  const actions = document.createElement("div");
  actions.className = "proposal-actions";
  const approve = document.createElement("button");
  approve.type = "button";
  approve.className = "approve-btn";
  approve.textContent = "✓ Approve";
  approve.onclick = () => {
    state.loading = true;
    state.error = null;
    state.applied = null;
    renderResult();
    updateSendState();
    post("patch:apply", {
      request: { proposalId: proposal.id, projectId: projectEl.value },
    });
  };
  const reject = document.createElement("button");
  reject.type = "button";
  reject.className = "secondary";
  reject.textContent = "✕ Reject";
  reject.onclick = () => {
    state.pending = null;
    state.error = null;
    renderResult();
  };
  actions.append(approve, reject);

  const caption = document.createElement("p");
  caption.className = "approve-note";
  const targetUrl = state.currentUrl || "preview";
  caption.textContent = `Approve will write to ${file} and reload ${targetUrl}`;
  card.append(botHead, text, diffCard, actions, caption);
  resultEl.append(card);
}

function renderReply(text) {
  const card = document.createElement("article");
  card.className = "msg-bot";
  const head = document.createElement("div");
  head.className = "bot-head";
  head.innerHTML =
    '<svg class="sparkle-icon" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M8 1l1.5 4.5L14 7l-4.5 1.5L8 13l-1.5-4.5L2 7l4.5-1.5L8 1z"/></svg><span class="bot-name">pointedit</span><span class="bot-meta">AI &middot; just now</span>';
  const body = document.createElement("p");
  body.className = "proposal-text";
  body.textContent = text;
  card.append(head, body);
  resultEl.append(card);
}

function note(text, className) {
  const el = document.createElement("p");
  el.className = className;
  if (className === "error") el.setAttribute("role", "alert");
  el.textContent = text;
  resultEl.append(el);
}

function renderResult() {
  resultEl.replaceChildren();
  const hasOutput =
    state.thread.length > 0 || state.loading || state.pending ||
    state.applied || state.reply || state.error;
  if (!hasOutput) {
    const welcome = document.createElement("div");
    welcome.className = "welcome";
    if (logoUrl) {
      const mark = document.createElement("img");
      mark.className = "welcome-mark";
      mark.src = logoUrl;
      mark.alt = "";
      welcome.append(mark);
    }
    const title = document.createElement("h2");
    title.className = "welcome-title";
    title.textContent = "Welcome back. Where should we pick up?";
    const sub = document.createElement("p");
    sub.className = "welcome-sub";
    sub.textContent =
      "Select a section in the preview or describe a change below.";
    welcome.append(title, sub);
    resultEl.append(welcome);
    return;
  }
  for (const item of state.thread) {
    const row = document.createElement("div");
    row.className = "msg-user-row";
    const bubble = document.createElement("div");
    bubble.className = "bubble user";
    const msg = document.createElement("p");
    msg.className = "bubble-text";
    msg.textContent = item.prompt;
    const meta = document.createElement("span");
    meta.className = "bubble-meta";
    meta.textContent = "you · just now";
    bubble.append(msg, meta);
    if (item.selector) {
      const tag = document.createElement("span");
      tag.className = "chip";
      tag.textContent = item.selector;
      bubble.append(tag);
    }
    const avatar = document.createElement("span");
    avatar.className = "avatar-u";
    avatar.textContent = "U";
    row.append(bubble, avatar);
    resultEl.append(row);
  }
  if (state.loading) note("Waiting for AI reply...", "notice");
  if (state.error) note(state.error, "error");
  if (state.reply) renderReply(state.reply);
  if (state.applied) note(`Applied: ${state.applied.join(", ")}`, "applied");
  if (state.pending) renderProposal(state.pending);
  resultEl.scrollTop = resultEl.scrollHeight;
}

function sendChat(customPrompt, customSection) {
  const prompt = (customPrompt ?? promptEl.value).trim();
  if (!prompt || projects.length === 0 || state.loading) return;
  const section = customSection ?? state.section ?? {
    selector: "",
    classes: [],
    text: "",
    htmlSnippet: "",
  };
  state.loading = true;
  state.pending = null;
  state.applied = null;
  state.reply = null;
  state.error = null;
  state.lastProjectId = projectEl.value;
  state.thread.push({ prompt, selector: section.selector || "" });
  if (customPrompt === undefined) promptEl.value = "";
  updateSendState();
  renderResult();
  post("chat:send", {
    request: {
      sectionId: section.id ?? "panel",
      selector: section.selector,
      classes: section.classes,
      text: section.text,
      htmlSnippet: section.htmlSnippet,
      prompt,
      projectId: projectEl.value,
      mode,
    },
  });
}

window.addEventListener("message", (event) => {
  const msg = event.data;
  if (msg?.type === "preview:update") {
    state.currentUrl = msg.url || state.currentUrl;
    if (msg.projectId) projectEl.value = msg.projectId;
    state.sections = msg.sections ?? [];
    setSection(null);
    renderOutline();
  }
  if (msg?.type === "sections:update") {
    state.sections = msg.sections ?? [];
    renderOutline();
  }
  if (msg?.type === "section:selected") setSection(msg.section);
  if (msg?.type === "chat:prompt") {
    setSection(msg.section ?? null);
    sendChat(msg.text, msg.section ?? null);
  }
  if (msg?.type === "config:updated") {
    projects = Array.isArray(msg.projects) ? msg.projects : [];
    renderProjects();
  }
  if (msg?.type === "chat:reply") {
    state.loading = false;
    state.pending = null;
    state.reply = typeof msg.text === "string" ? msg.text : "";
    state.error = null;
    state.applied = null;
  }
  if (msg?.type === "patch:propose") {
    state.loading = false;
    state.pending = msg.proposal;
    state.reply = null;
    state.error = null;
    state.applied = null;
  }
  if (msg?.type === "patch:applied") {
    state.loading = false;
    state.pending = null;
    state.applied = msg.files ?? [];
    state.error = null;
  }
  if (msg?.type === "error") {
    state.loading = false;
    state.applied = null;
    state.error = msg.message || "request failed";
  }
  updateSendState();
  renderResult();
});

if (clearSecEl) clearSecEl.onclick = () => setSection(null);
if (projectEl) {
  projectEl.addEventListener("change", () => {
    state.lastProjectId = projectEl.value;
    const project = projects.find((p) => p.id === projectEl.value);
    if (!project) return;
    const pattern = project.urlPattern.trim();
    const nextUrl = /^https?:\/\//i.test(pattern) ? pattern : `http://${pattern}`;
    post("project:selected", { url: nextUrl, projectId: project.id });
  });
}
if (sendEl) sendEl.onclick = () => sendChat();
if (promptEl) {
  promptEl.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") sendChat();
  });
}

renderProjects();
renderOutline();
renderResult();
