# Pointedit

Inspect page sections on a local/LAN page, attach a chat instruction, and let AI
propose a unified diff. Files are only written after you approve.

Website: https://pointedit.my.id/

## Components

- **VS Code / Antigravity extension** (`src/`, `media/`): starts the bridge on
  `127.0.0.1:47611` when the IDE activates, opens the panel, shows proposals,
  applies approved diffs.
- **Bridge** (`src/bridge/`): WebSocket server on `127.0.0.1` with token auth,
  project registry (local/SSH), candidate file search, AI adapter, diff apply
  with backup. Runs either inside the IDE extension or standalone
  (`dist/bridge.cjs`).
- **Browser extension** (`chrome-extension/`, MV3): injects on
  `localhost`/`127.0.0.1`/LAN pages, outlines sections heuristically, adds a
  Chat badge per section, shows the floating chatroom, forwards requests to the
  bridge.

## Quick start (IDE remote + tunnel)

1. Open IDE → Remote-SSH to the server → open the project folder. The extension
   activates on startup and starts the bridge on `127.0.0.1:47611`.
2. Forward port `47611` from the server to your machine. IDEs often do not
   auto-forward a bridge port; use **Ports** panel → `+ Forward a Port` →
   `47611` once (host `127.0.0.1`). Verify locally:
   `curl -s http://127.0.0.1:47611/handshake` → `{"token":"..."}`.
3. Load `chrome-extension/` unpacked in your browser (env note: Dia is
   Chromium-based; use `chrome://extensions` developer mode or `dia://extensions`).
4. Open the target page → click the Pointedit toolbar icon → click a section
   **Chat** badge → pick **Edit** or **Explain** → choose project (default
   "Auto (match URL)") → **Send**. **Edit** returns a diff with
   **Approve**/**Reject**; **Explain** returns plain text only.

See `docs/Setup.md` for the full setup (always-on bridge service, Mac launchd
SSH tunnel, rsync update flow).

## Settings (gear in chatroom)

Click the **⚙** button in the chatroom header (next to minimize/close) to open
the settings window. Fields: bridge host/port, projects (ID, URL pattern, root,
optional SSH host/path), SSH allowlist, AI backend, API key, base URL, model,
custom command, plus **Test connection** and **Save**.

- Connection host/port are stored in browser extension storage
  (`chrome.storage.local`) and trigger `bridge:reconnect`.
- Projects/SSH/AI settings read/write the bridge's `config.json` through the
  WebSocket API (`config:get` / `config:save`). Saving requires the bridge to
  have been started with a config file path (standalone CLI or IDE settings).
- Project selection in the chatroom dropdown is per-tab and overrides URL
  matching.

## Commands

```bash
npm install
npm run typecheck        # tsc --noEmit
npm run build            # bundles dist/extension.js (VS Code extension)
npm run build:chrome     # bundles background/content/options to chrome-extension/
npm run build:bridge     # bundles dist/bridge.cjs (standalone bridge)
npm test                 # builds and runs all tests under test/
npm run bridge -- /path/to/workspace-or-config.json
```

## Standalone bridge (without IDE)

```bash
npm run build:bridge
node dist/bridge.cjs /path/to/workspace-or-config.json
```

`config.json` accepts `projects`, `sshAllowlist`, `aiBackend`, `aiBaseUrl`,
`aiModel`, `aiCommand`, `apiKey`, `backupDir` (same fields as IDE settings).
`OPENAI_API_KEY` in the environment is used by the http backend.

## Configuration

IDE settings:

- `pointedit.projects`: `[{ "id", "urlPattern", "root", "ssh": { "host", "path" } }]`
- `pointedit.sshAllowlist`: allowed SSH hosts.
- `pointedit.aiBackend`, `pointedit.aiBaseUrl`, `pointedit.aiModel`,
  `pointedit.aiCommand`, `pointedit.previewWidth`, `pointedit.previewHeight`.

AI adapter uses an API key (IDE SecretStorage or `config.json` `apiKey` or
`OPENAI_API_KEY`) with OpenAI-compatible HTTP, or falls back to CLI backends
(`opencode`, `antigravity`, `codex`, `custom`).

## Status

Core logic, protocol, security checks, and tests pass (`npm test`). Chrome
extension, floating chatroom, per-tab project selection, gear settings, bridge
config sync, and Explain/Edit modes are implemented; see `docs/Plan.md` for
remaining items and known limitations.
