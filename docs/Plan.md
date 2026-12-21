# Plan / Handoff

## Done (Phase 1 skeleton)

- Protocol types + parser.
- Project registry (URL match + SSH host validation).
- Candidate file search (local `rg`, remote `ssh rg`).
- AI adapter (HTTP OpenAI-compatible, CLI `opencode run` fallback) + reply parser.
- Unified diff parser, applier with context check, writer with traversal guard and backup.
- Bridge WebSocket host with token + origin checks, proposal store, apply.
- VS Code activation: start bridge, commands `pointedit.openPanel`, `pointedit.copyToken`; minimal webview chat/diff/approve.
- Chrome MV3 skeleton: manifest, content script heuristic sections + badges, background WS, CSS.
- Unit tests for registry, SSH allowlist, diff parse/apply, traversal, AI reply, prompt build.

## Phase 2–4 (done)

- Panel webview: project selector, mode selector (edit/explain), prompt textarea,
  Send button (Ctrl/Cmd+Enter), status line, preview, Approve/Reject.
- Bridge handshake verified: valid token + `vscode-webview://` origin → `hello`;
  wrong token rejected; bad origin rejected.
- Chrome extension: content script popover replaces `window.prompt`; CSS overlay;
  background service worker discovers bridge via `/handshake`, reconnects every
  3 s, retries port range from settings.
- `opencode run --format json` verified live (JSONL `type:"text"` parts;
  `extractOpencodeText` collects text, falls back to raw stdout).
- HTTP path verified live against OpenAI-compatible gateway (SSE handling in
  `extractHttpText`, plain JSON completions, raw fallback).
- No `--auto`/auto-approve flag anywhere in the adapter.
- `applyDiff` local verified: rewrite, backup, mismatch reject, `../` escape
  reject, missing file reject. SSH apply verified against allowlisted host;
  non-allowlisted host rejected.
- `findCandidateFiles` verified local and via SSH.

## Phase 5 (done in working tree)

- Chrome floating chatroom (`chatroom.ts`): dragged position remembered, minimize/
  close, Edit/Explain tabs, selector shown, diff with Approve/Reject, messages,
  pending spinner, status/notices, error display (`diff.ts` for diff rendering).
- Explain fix: `chat:reply` server message; `parseReply(text, mode="edit")`
  returns text for Explain; `askAi` threads mode; `submitChat` returns
  `PatchProposal | { text }`.
- Settings sync: bridge protocol `config:get`/`config:save` with
  `ConfigSnapshot`/`ConfigSaveRequest` and `parseConfigSave` validation;
  `startBridge` `getConfig`/`saveConfig`; standalone `cli.ts` reads/writes
  `config.json` (chmod 600, `apiKey`), VS Code settings sync.
- Settings UI moved out of browser extension management: `options_ui` removed
  from `manifest.json`; chatroom gear (⚙) button opens `options.html` in a
  popup window (`chrome.windows.create({ type: "popup", width: 480, height: 680 })`)
  via background `open:options`. Form: host/port, projects with optional SSH,
  SSH allowlist, AI backend/key/base-url/model/command, Test connection, Save.
- Per-tab project selector in chatroom dropdown ("Auto (match URL)" + projects);
  background caches projects from `config:get`/`config:data` broadcasts and
  pushes `config:projects` to tabs; projectId sent in `chat:send`/`patch:apply`.
- `onStartupFinished` activation so the IDE starts the bridge without opening the
  Pointedit view; status bar shows bridge client count.
- Tests: 26 passing (`npm test`), including Explain-mode `parseReply`,
  `parseConfigSave` validation, WS config roundtrip.

## Next steps (in order)

1. **Real E2E in target browser/IDE**: verify section overlay, chatroom, gear
   settings save, project dropdown, Edit diff/Approve, Explain text on the LAN
   page through an IDE-forwarded port.
2. **Adopt proven features**: DOM→source mapping (`file:line`), element
   screenshot, undo from backup.
3. **Security gate**: run the 20-point review before release; verify no secret
   leaks, origin checks, path guards, config save validation.

## Open risks

- IDE port forwarding for `47611` may need a one-time manual forward, and can
  drop after reconnect.
- Backup dir from IDE runs uses extension global storage; ensure directory
  exists (writer creates recursively).
- CLI output shapes for non-opencode backends are unverified; unknown output is
  treated as plain text.
