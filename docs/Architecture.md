# Architecture

## Flow

1. User opens a page matching the content script (`localhost`, `127.0.0.1`, or on demand on custom LAN/staging pages via `activeTab`). The content script injects and heuristically lists section
   candidates (`header`, `footer`, `section`, `main > *`, class containing
   section/hero/banner, direct body divs) that are wide/tall enough.
2. Each candidate renders an outline plus a Chat badge. Clicking a badge opens
   the floating chatroom (`chatroom.ts`) with mode tabs **Edit**/**Explain**,
   a per-tab project dropdown, and a message input. Sending posts a `chat:send`
   message to the background service worker, which forwards it to the bridge.
3. Bridge maps `projectId` (project dropdown value or URL) to a project config,
   searches candidate files with `rg` (locally or `ssh <host> rg`), builds a
   prompt with DOM data treated as untrusted data, and calls the AI adapter.
4. AI reply is parsed. In **Explain** mode (`parseReply(text, "explain")`) the
   reply is always returned as plain text (`chat:reply`). In **Edit** mode a
   ```diff fence becomes a `PatchProposal` (id, diff, explanation, candidates);
   replies without a diff are returned as `chat:reply` text.
5. Proposal is sent back to the client. The user clicks Approve, which sends a
   `patch:apply` message with the proposal and project id.
6. Writer validates that every path stays inside the project root, parses the
   unified diff, checks context lines match, copies a backup into `backupDir`,
   then rewrites the file. SSH targets use `scp` after host allowlist validation.
   Applied files are broadcast to all sockets as `patch:applied`.

## Processes

- **IDE extension** (`src/extension.ts`, `src/webview/panel.ts`): starts the
  bridge on `127.0.0.1:47611` on activation (`onStartupFinished`), renders the
  panel webview (project/mode/prompt), preview, settings sync, and applies
  proposals via the shared bridge functions.
- **Bridge** (`src/bridge/host.ts`, `protocol.ts`, `ai.ts`, `writer.ts`,
  `search.ts`, `projectRegistry.ts`, `preview.ts`): shared core. Runs either
  inside the IDE extension or standalone through `cli.ts`
  (`dist/bridge.cjs <config.json|workspace>`).
- **Browser extension** (`chrome-extension/`): background service worker
  (`background.ts`) discovers the bridge via `/handshake`, opens the socket,
  caches projects from `config:data`, handles status/reconnect/settings window
  messages; content script (`content.ts`, `chatroom.ts`, `diff.ts`) draws the
  overlay and chatroom; settings window (`options.html/.ts/.css`) is opened from
  the chatroom gear button.

## Settings and state

- Connection host/port: `chrome.storage.local` (`pointeditHost`,
  `pointeditPort`), default `127.0.0.1:47611`.
- Projects, SSH allowlist, AI config: live in bridge `config.json` (standalone)
  or IDE settings/SecretStorage; browser settings read/write via
  `config:get`/`config:save` and receive `config:data` broadcasts.
- Active project selection: per-tab in the chatroom dropdown; default
  "Auto (match URL)" sends the page URL for registry matching.

## Security boundaries

- Bridge binds `127.0.0.1`. `/handshake` serves the token only to requests with
  no Origin or a `chrome-extension://` Origin. Every WebSocket upgrade requires
  `?token=<token>`; origin must be empty, `vscode-webview://`, or
  `chrome-extension://`.
- DOM text and HTML are serialized into the prompt as data, with explicit
  instructions to treat them as untrusted and never run commands.
- SSH hosts must pass `validateSshHost` (safe characters + allowlist). All
  `ssh`/`scp`/`rg` calls use argument arrays, never string interpolation.
- Write access only happens through `patch:apply`, after user approval. Paths
  with `..` or absolute paths are rejected by `isInsideRoot`.
- Secrets live in process env, IDE SecretStorage, `config.json` (chmod 600),
  or the bridge token; API keys are never returned by `config:get`.
- `config:save` input is validated (`parseConfigSave`) and the bridge's project
  list is refreshed from the saved snapshot.

## Known limitations

- Section detection is generic heuristic; no framework source mapping yet.
- Backup files overwrite per run; undo command not implemented.
- IDE port forwarding for `47611` can require a one-time manual forward.
- `opencode run --format json` output parsing uses the same diff-fence parser as
  HTTP; verify live when CLI output changes.
