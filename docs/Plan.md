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

## Next steps (in order)

1. **Wire panel input + section payload**: panel currently has no textarea or section selection; add minimal chat input and show proposal diff + Approve/Reject.
2. **Bridge handshake in webview**: port/token injected via HTML works, but origin check in `host.ts` rejects `vscode-webview://` only in specific format; verify in real VS Code.
3. **Chrome config flow**: popup or options page to store `pointeditPort`/`pointeditToken`; currently `chrome.storage` read but nothing writes it.
4. **Test real AI path**: run `opencode run --format json` once and adjust `parseReply`/JSON extraction if needed.
5. **E2E local**: map a test project, start dev server, select section, generate diff, approve, confirm file change and backup.
6. **SSH E2E**: add allowlisted host, test `findCandidateFiles` and `applyDiff` over `scp`.
7. **Adopt proven features**: DOM→source mapping (`file:line`), element screenshot, Explain read-only mode in UI, undo from backup.
8. **UX**: replace `window.prompt` in content script with in-page chat popover; show all section chips.
9. **Security gate**: review all 20 points before release; verify no secret leaks, origin checks, path guards.

## Open risks

- Webview origin string in real VS Code may differ from `vscode-webview://`; check `req.headers.origin` and adjust allowlist safely.
- `applyDiff` remote path uses `${ssh.path}/${p.file}`; fine after `isInsideRoot`.
- Backup dir is `context.globalStorageUri.fsPath`; make sure directory exists (writer creates recursively).
- `opencode` JSON output shape unverified; treat unknown as plain text.
