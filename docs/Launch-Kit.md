# Pointedit — Global Launch Kit (US / EU / Global Dev Market)

> Status: Ready-to-use drafts grounded in Pointedit v0.2.13 (`https://pointedit.my.id/`, `Harasya.pointedit`).
> Complete the **Go/No-Go Blockers** below before publishing any external link.

---

## 0. Pre-Launch Go/No-Go Blockers (Owner Actions)

1. **Make GitHub repo public** — `https://github.com/harasya/pointedit` currently returns **404 (PRIVATE)** while `pointedit.my.id` links to it as "Open source".
2. **Add an OSI-approved `LICENSE` file** (e.g. `MIT` or `Apache-2.0`) and set `"license"` in `package.json`. Required for **Open VSX** and expected by Hacker News / Reddit developers.
3. **Publish extension to Open VSX** (`ovsx publish`) so Cursor, Windsurf, VSCodium, and Trae users can install in 1 click.
4. **Publish `chrome-extension/` to Chrome Web Store** — manifest permissions are now narrowed (`localhost`/`127.0.0.1` default + `activeTab` + `scripting` + `optional_host_permissions`), hardcoded LAN IP removed, and `/privacy.html` added.
5. **Deploy updated `site/`** (includes `/privacy.html` and updated `sitemap.xml`).
6. **Record 1 real 20-second demo GIF / MP4** (script in Section 4) and embed it in `README.md` and `site/index.html`.
7. **Set GitHub repo description + topics**: `vscode-extension`, `chrome-extension`, `ai-coding`, `diff`, `developer-tools`, `visual-editor`.

---

## 1. Competitor Matrix & Positioning

| Tool | Model / Setup | Key Limitation | Pointedit's Wedge |
|---|---|---|---|
| **Stagewise** | IDE extension + injected web toolbar | Requires framework toolbar integration; tied to supported agent flows | Zero app code / SDK injection — works on any rendered page via Chrome MV3 + `activeTab` |
| **Frontman** | Open-source runtime bridge | Injects helper into framework runtime | Works with plain HTML, Rails, Laravel, Next.js, Vue, etc. without touching app code |
| **UI Caliber** | Local proxy (`localhost:3100`) + Cursor extension | Cursor-focused + proxy hop | Direct URL inspection + works in VS Code / Antigravity / standalone CLI bridge |
| **Onlook** | Standalone desktop/canvas editor | Primarily Next.js + Tailwind | Keep your own IDE, stack, and browser |
| **Builder.io** | Enterprise visual SaaS | Cloud-heavy / proprietary lock-in | 100% local-first loopback bridge, BYO AI key/CLI, free open source |
| **Inspecta / VisBug** | Browser CSS inspector | Manual edits or copy-paste CSS | Chat → `rg` file search → **unified diff proposal → Approve/Reject + backup** |

**Core positioning line (use everywhere):**
> **Click any section on your live localhost page, chat with your AI backend, and apply the unified diff only after you approve.**

**3 trust pillars for skeptical senior devs:**
1. **No silent overwrites** — zero auto-approve flags, automatic backups before write.
2. **Zero lock-in (BYO AI)** — OpenAI-compatible HTTP API key or local CLI (`opencode`, `antigravity`, `codex`, custom).
3. **Zero app instrumentation** — no SDK, no proxy, no framework plugin.

---

## 2. Marketplace ASO / SEO Keyword Pack

### Target search queries (high intent)
- `visual ai editor vscode`
- `click element edit code ai`
- `localhost inspector ai`
- `unified diff approval ai`
- `bring your own key ai frontend`
- `browser to vscode ai bridge`

### VS Code Marketplace & Open VSX
- **Display Name:** `Pointedit — Visual AI Section Editor`
- **Short Description:** `Click any live localhost section, chat with your AI backend, and apply unified diffs only after approval.`
- **Categories:** `Visualization`, `Other`
- **Keywords:** `ai`, `visual-editor`, `diff`, `inspector`, `localhost`

### Chrome Web Store
- **Name:** `Pointedit Inspector`
- **Summary (≤132 chars):** `Click live page sections, chat with your local AI bridge, and apply unified diffs in VS Code only after approval.`
- **Category:** `Developer Tools`
- **Detailed description lead:**
  > Pointedit Inspector connects your browser directly to your local Pointedit bridge (`127.0.0.1:47611`) so you can click any section on a running page, ask for edits or explanations, and review a unified diff before a single byte touches disk. Pairs with the Pointedit VS Code extension or standalone bridge (`node dist/bridge.cjs`). Works with your own OpenAI-compatible API key or CLI backends (`opencode`, `antigravity`, `codex`, custom).
- **Single-purpose statement (for CWS review):**
  > Lets web developers select DOM sections on their active tab and send edit/explain requests to a local Pointedit IDE bridge for diff-approved source updates.
- **Permission justifications (for CWS review):**
  - `storage`: stores the user-configured local bridge host and port (`chrome.storage.local`).
  - `activeTab`: grants temporary access to the active tab only when the user clicks the toolbar icon.
  - `scripting`: injects the inspector overlay and chat UI on demand when the user clicks the toolbar icon on custom LAN/staging origins.
  - `host_permissions` (`http://localhost/*`, `http://127.0.0.1/*`): connects to the local bridge `/handshake` and WebSocket endpoint and injects automatically on local dev pages.
  - `optional_host_permissions` (`http://*/*`, `https://*/*`): requested only at runtime if the user explicitly configures a non-local bridge host in Settings.
- **Privacy Policy URL:** `https://pointedit.my.id/privacy.html`

---

## 3. 20-Second Demo Video Script & Storyboard


> **Generated demo assets live at:**
> - GIF (`README` / HN / Reddit): `https://pointedit.my.id/demo/pointedit-demo.gif`
> - `16:9` MP4 (`1280x720`, 20s): `https://pointedit.my.id/demo/pointedit-demo-16x9.mp4`
> - `9:16` MP4 (`1080x1920`, 20s): `https://pointedit.my.id/demo/pointedit-demo-9x16.mp4`

Record ONE real flow (`localhost` landing page → click Hero badge → type prompt → diff appears → click Approve → page updates). Export **two crops**: `16:9` (README / HN / X / Product Hunt) and `9:16` (YouTube Shorts / Reels / TikTok).

| Time | On-Screen Visual | On-Screen Caption | Voiceover / Beat |
|---|---|---|---|
| `0:00–0:03` | Messy split screen: browser + copying selector/file path into AI chat | `Stop copy-pasting selectors into AI chat.` | Pattern interrupt (pain) |
| `0:03–0:07` | Click Pointedit icon → section outlines appear → click **Hero** Chat badge | `Click the exact section on localhost.` | Instant visual hook |
| `0:07–0:11` | Type: `"Shorten the headline and tighten padding"` → press Send | `Describe the change in plain English.` | Show BYO AI working |
| `0:11–0:16` | Floating chatroom shows clean unified diff (`-` red / `+` green) + backup notice | `Nothing touches disk until you Approve.` | Trust / safety moment |
| `0:16–0:20` | Click **Approve** → HMR refreshes the page cleanly + end card (`pointedit.my.id`) | `Pointedit · Free & Open Source` | Clear CTA |

**Recording checklist:** clean browser profile, zoom 125%, dark/light contrast clear, hide bookmarks bar, zero personal tabs/IPs visible, keep cursor deliberate.

---

## 4. Ready-to-Post Community Drafts

> Post manually from your own accounts and reply genuinely to early comments. Space Reddit posts across different days.

### A. Hacker News — `Show HN`
**Title:** `Show HN: Pointedit – Click a localhost section, review an AI diff before writing`

**Body:**
> I got tired of AI coding agents rewriting files I didn't ask them to touch every time I wanted a small UI tweak — and tired of manually copying DOM snippets and file paths into chat.
>
> So I built Pointedit: a Chrome MV3 inspector + VS Code extension (or standalone Node bridge) that lets you click any rendered section on localhost, describe the change, and review a unified diff before anything touches disk.
>
> How it works:
> - Chrome extension outlines page sections (`localhost`/`127.0.0.1` by default, or any tab via `activeTab` on click) and opens a floating chatroom with Edit / Explain modes.
> - A local bridge (`127.0.0.1:47611`, per-session token, origin checks) maps the URL to your project, searches candidate files with `rg`, and calls your AI backend.
> - You bring your own backend: any OpenAI-compatible HTTP endpoint or CLI (`opencode`, `antigravity`, `codex`, or custom).
> - Edit mode always returns a unified diff with Approve/Reject, path-traversal guards, context verification, and backups before write. No auto-approve flag exists.
> - Also works over Remote-SSH via an explicit SSH allowlist.
>
> Links:
> - Site: https://pointedit.my.id/
> - VS Code Marketplace: https://marketplace.visualstudio.com/items?itemName=Harasya.pointedit
> - Open VSX (Cursor/Windsurf/VSCodium): https://open-vsx.org/extension/harasya/pointedit
> - Source: https://github.com/harasya/pointedit
>
> Would love feedback on the section-detection heuristics and whether the standalone bridge or VS Code workflow feels cleaner to you.

---

### B. Reddit (5 distinct angles — do NOT copy-paste)

1. **`r/vscode`** — *"I built a VS Code + Chrome bridge that turns clicked localhost sections into unified diffs (no auto-writes)"*
   - Angle: technical architecture (`127.0.0.1:47611` WebSocket + `rg` search + backup-first diff apply + zero SDK injection). Ask which IDE fork (Cursor/Windsurf/VSCodium) needs Open VSX first.
2. **`r/webdev`** — *"Tired of copying DOM snippets into AI chat for tiny UI tweaks — built a click-to-diff inspector"*
   - Angle: attach the 20-second GIF/video directly! Short 4-line post explaining Explain vs Edit mode and BYO API key.
3. **`r/frontend`** — *"Feedback wanted: click-to-edit browser inspector that never overwrites files without diff approval"*
   - Angle: focus on layout heuristics (`header`, `section`, `main > *`) and ask frontend devs where heuristic matching breaks in their apps.
4. **`r/SideProject`** — *"Shipped Pointedit: visual section editor for localhost powered by your own AI key/CLI (free & OSS)"*
   - Angle: builder story — started as a personal itch working on Remote-SSH servers, turned into a dual VS Code + Chrome MV3 tool.
5. **AI CLI communities (e.g. `r/LocalLLaMA` / OpenCode / Codex Discord)** — *"Use your local OpenAI-compatible model or CLI to visually patch UI sections with diff approval"*
   - Angle: emphasize zero new subscription, works with any OpenAI-compatible base URL (`OLLAMA`, `vLLM`, `OpenRouter`, etc.) or CLI backend.

---

### C. Product Hunt Kit
- **Tagline (≤60 chars):** `Click live UI sections. Approve the AI diff before writing.`
- **Description (≤260 chars):** `Pointedit connects your browser to VS Code via a local loopback bridge. Click any section on localhost, chat with your own AI API or CLI (Codex, OpenCode, Antigravity), and merge unified diffs only after you approve — with backups included.`
- **Topics:** `Developer Tools`, `Open Source`, `Artificial Intelligence`, `Chrome Extensions`
- **Gallery order (5 slides):**
  1. 20s demo video / GIF (click → diff → approve)
  2. Before vs After split graphic (*"Copy-paste paths"* vs *"Click → Diff → Approve"*)
  3. Edit vs Explain mode screenshot
  4. Security boundary diagram (loopback token, origin check, SSH allowlist, backups)
  5. BYO AI backends card (`OpenAI-compatible`, `OpenCode`, `Codex`, `Antigravity`, `Custom CLI`)
- **First maker comment:** Mirror the honest tone of the Show HN body; explicitly note what is supported today vs on the roadmap (Open VSX, Chrome Web Store link).

---

### D. X / Twitter Launch Thread (4 tweets)
1. **Hook + 20s video:**
   `I stopped letting AI agents blindly rewrite my files for small UI tweaks.`
   `Built Pointedit: click any section on localhost, chat your change, and review the unified diff. Nothing writes until you click Approve.`
2. **No lock-in:**
   `No SDK to install. No new subscription. Bring your own OpenAI-compatible API key or CLI (Codex, OpenCode, Antigravity, or custom).`
3. **Security:**
   `Runs on a loopback bridge (127.0.0.1:47611) with per-session tokens, origin checks, SSH allowlist, path guards, and automatic backups before every write.`
4. **CTA:**
   `Free & open source:`
   `• Site: pointedit.my.id`
   `• VS Code: marketplace.visualstudio.com/items?itemName=Harasya.pointedit`
   `• Open VSX: open-vsx.org/extension/harasya/pointedit`
   `• Source: github.com/harasya/pointedit`

---

### E. Dev.to Article Outline
- **Title:** *Why I Built a Click-to-Diff Bridge Instead of Another Autonomous Coding Agent*
- **Sections:**
  1. The annoyance of prompt-looping tiny visual tweaks (and unintended refactors).
  2. Architecture in 1 diagram: Browser MV3 → Loopback WS Bridge → `rg` → AI → Unified Diff → Backup-first Writer.
  3. Treating DOM snippets as untrusted input (prompt safety + path traversal guards + SSH allowlist).
  4. Supporting HTTP + CLI AI backends behind one tiny adapter.
  5. Try it in 30 seconds (local quickstart) + what's next.

---

### F. Micro-Creator & Dev Newsletter Outreach (US / EU)
**Subject:** `Quick open-source tool: click localhost UI sections → approve AI diffs`

> Hi {Name},
>
> Big fan of your coverage on {specific video/issue}. I built a free open-source tool called **Pointedit** that fixes one specific AI-coding annoyance: making visual tweaks without letting an agent silently overwrite unrelated files.
>
> You click a section on `localhost`, type a prompt, and review a unified diff using your own API key or CLI (`Codex`, `OpenCode`, `Antigravity`). Nothing touches disk until you click Approve.
>
> 20s demo & install: https://pointedit.my.id/
> Source: https://github.com/harasya/pointedit
>
> Happy to share a quick walkthrough or fix anything rough if it's worth a look for {audience/newsletter}.
>
> Best,
> Harasya

---

## 5. Free Directories & Awesome Lists (Submit After Blockers Cleared)
- **Open VSX Registry** (Cursor / Windsurf / VSCodium / Trae discovery)
- **AlternativeTo** (tag as alternative to *Stagewise*, *Onlook*, *Builder.io*)
- **SaaSHub**
- **GitHub Awesome Lists** (via focused, concise PRs): `awesome-vscode`, `awesome-ai-coding`, `awesome-devtools`

---

## 6. 14-Day Rollout Sequence
- **Days 1–2:** Clear Go/No-Go blockers (public repo, LICENSE, Open VSX, CWS submission, deploy `site/`).
- **Days 3–4:** Record 20s demo (`16:9` + `9:16`), update README & hero with GIF.
- **Days 5–6:** Soft launch on `r/vscode` + X thread + Dev.to article. Collect feedback, fix top friction point.
- **Days 7–9:** Post `Show HN` (Tuesday–Thursday, ~13:00–15:00 UTC / 20:00–22:00 WIB) + `r/webdev` with video.
- **Days 10–12:** Submit directories/Awesome lists + send 20 tailored outreach emails to micro-YouTubers/newsletters.
- **Days 13–14:** Run **Product Hunt** launch once install links, reviews, and demo assets are proven.
