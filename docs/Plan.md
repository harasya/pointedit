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

## Phase 3 (done in working tree)

- `opencode run --format json` verified live: output is JSONL with `type:"text"` events carrying `part.text`. `extractOpencodeText` collects text parts; falls back to raw stdout if no JSON events.
- HTTP path verified live against local 9router (`http://127.0.0.1:20128/v1`, model `hemat`): gateway returned `text/event-stream` chunks even without `stream:true`. `extractHttpText` handles SSE (`data:` lines, ignores `[DONE]`), plain JSON completions, and raw fallback.
- No `--auto` / auto-approve flag anywhere in the adapter.
- 12/12 unit tests pass (added SSE, JSON completion, fallback, opencode JSONL tests).

## Phase 4 (verified in tests + live scripts)

- `applyDiff` local verified: file rewritten, backup saved (`src__hero.jsx`), mismatch rejected, `../` escape rejected, missing file rejected. Covered by `test/apply.test.ts`.
- `findCandidateFiles` local verified: finds file by class token, skips tokens shorter than 3 chars. Covered by test.
- SSH apply verified live against `localhost` (sshd running on this machine) with allowlisted host: candidates found, diff applied via scp, remote file changed, backup saved. Non-allowlisted host rejected (`ssh host not allowed`).
- Bridge handshake re-verified: valid token + `vscode-webview://` origin → `hello`; bad token → rejected; bad origin → rejected.
- `npm run test` runs all tests (14 pass).

## Next steps (in order)

1. **Real VS Code E2E**: open extension in VS Code, confirm webview origin header value matches allowlist, panel chat → proposal → Approve writes file.
2. **Real Chrome E2E**: load unpacked extension, popup save port/token, select section on localhost, popover send, proposal appears.
3. **Adopt proven features**: DOM→source mapping (`file:line`), element screenshot, Explain read-only mode UI wiring, undo from backup.
4. **Panel section context**: content script requests currently use `projectId: location.host`; verify registry resolution and optionally let popover select project explicitly.
5. **Security gate**: review all 20 points before release; verify no secret leaks, origin checks, path guards.

## Open risks

- Webview origin string in real VS Code may differ from `vscode-webview://`; check `req.headers.origin` and adjust allowlist safely.
- `applyDiff` remote path uses `${ssh.path}/${p.file}`; fine after `isInsideRoot`.
- Backup dir is `context.globalStorageUri.fsPath`; make sure directory exists (writer creates recursively).
- `opencode` JSON output shape unverified; treat unknown as plain text.
