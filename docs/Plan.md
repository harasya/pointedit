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
- 7 unit tests passing: registry, SSH allowlist, diff parse/apply, traversal, AI reply, prompt build.

## Phase 2 (done in working tree)

- Panel webview now has project selector, mode selector (edit/explain), prompt textarea, Send button (Ctrl/Cmd+Enter), status line, Approve/Reject buttons.
- Bridge WebSocket handshake verified by script: valid token + `vscode-webview://` origin gets `hello`, wrong token rejected, bad origin rejected.
- Chrome extension has popup (`popup.html`/`popup.ts`) to store `pointeditPort` + `pointeditToken`, reconnects on change and on `bridge:reconnect`.
- Content script popover replaces `window.prompt`.
- `npm run build:chrome` bundles all three Chrome scripts.

## Next steps (in order)

1. **Test real AI path**: run `opencode run --format json` once and adjust `parseReply`/JSON extraction if needed.
2. **E2E local**: map a test project, start dev server, select section, generate diff, approve, confirm file change and backup.
3. **SSH E2E**: add allowlisted host, test `findCandidateFiles` and `applyDiff` over `scp`.
4. **Bridge origin check in real VS Code**: origin string for VS Code webviews may include a different scheme/host; verify against actual value, do not loosen blindly.
5. **Adopt proven features**: DOM→source mapping (`file:line`), element screenshot, Explain read-only mode UI wiring, undo from backup.
6. **Panel section context**: content script requests currently use `projectId: location.host`; verify registry resolution and optionally let popover select project explicitly.
7. **Security gate**: review all 20 points before release; verify no secret leaks, origin checks, path guards.

## Open risks

- Webview origin string in real VS Code may differ from `vscode-webview://`; check `req.headers.origin` and adjust allowlist safely.
- `applyDiff` remote path uses `${ssh.path}/${p.file}`; fine after `isInsideRoot`.
- Backup dir is `context.globalStorageUri.fsPath`; make sure directory exists (writer creates recursively).
- `opencode` JSON output shape unverified; treat unknown as plain text.
