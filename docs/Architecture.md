# Architecture

## Flow

1. User opens a `localhost` page. Chrome content script injects and heuristically lists section candidates (`header`, `footer`, `section`, `main > *`, class containing section/hero/banner, direct body divs) that are wide/tall enough.
2. Each candidate renders an outline plus a Chat badge. Clicking Chat asks for an instruction and sends a `chat:send` message over the Chrome extension WebSocket to the bridge.
3. Bridge maps `projectId` (or URL) to a project config, searches candidate files with `rg` (locally or `ssh <host> rg`), builds a prompt with DOM data treated as untrusted data, and calls the AI adapter.
4. AI reply is parsed. A ```diff fence becomes a `PatchProposal` (id, diff, explanation, candidates). Plain text is returned as an error/explanation message.
5. Proposal is sent back to the client. The user clicks Approve, which sends `patch:apply` with the proposal and project id.
6. Writer validates that every path stays inside the project root, parses the unified diff, checks context lines match, copies a backup into `backupDir`, then rewrites the file. SSH targets use `scp` after host allowlist validation.

## Security boundaries

- Bridge binds `127.0.0.1` on an ephemeral port. Every WebSocket upgrade requires `?token=<token>`; origin must be empty, `vscode-webview://`, or `chrome-extension://`.
- DOM text and HTML are serialized into the prompt as data, with explicit instructions to treat them as untrusted and never run commands.
- SSH hosts must pass `validateSshHost` (safe characters + allowlist). All `ssh`/`scp`/`rg` calls use argument arrays, never string interpolation.
- Write access only happens through `patch:apply`, after user approval. Paths with `..` or absolute paths are rejected by `isInsideRoot`.
- Secrets live in process env or token; never sent to the page.

## Known limitations

- Webview panel shows chat/diff only; no page preview yet.
- Chrome content script uses `window.prompt` for instruction input (placeholder UI).
- Section detection is generic heuristic; no framework source mapping yet.
- `opencode run --format json` output parsing uses the same diff-fence parser as HTTP; verify live.
- Backup files overwrite per run; undo command not implemented.
