# Pointedit

Click any section on your live local page, attach a chat instruction, and let
your AI backend propose a unified diff. **Nothing is written until you approve.**

Website: [pointedit.my.id](https://pointedit.my.id/) ·
[VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=Harasya.pointedit) ·
[Open VSX](https://open-vsx.org/extension/harasya/pointedit)

![Pointedit demo: click a live section, chat instruction, approve unified diff](https://pointedit.my.id/demo/pointedit-demo.gif)

Demo videos: [16:9 MP4](https://pointedit.my.id/demo/pointedit-demo-16x9.mp4) ·
[9:16 Shorts/Reels MP4](https://pointedit.my.id/demo/pointedit-demo-9x16.mp4)

## Why Pointedit

- **Click-to-diff workflow:** inspect rendered sections directly in the browser
  instead of copying file paths and DOM snippets into chat.
- **No silent overwrites:** Edit mode always returns a unified diff with
  **Approve** / **Reject** and automatic file backups. Explain mode returns
  plain text only.
- **Bring your own AI:** use an OpenAI-compatible HTTP API key or CLI backends
  (`opencode`, `antigravity`, `codex`, or a custom command).
- **Local-first & guarded:** loopback bridge (`127.0.0.1:47611`), per-session
  token, origin checks, SSH allowlist, and path-traversal guards.

## Components

- **VS Code / Antigravity extension** (`src/`, `media/`): starts the bridge on
  `127.0.0.1:47611` on startup, hosts the side panel, and applies approved
  diffs.
- **Bridge** (`src/bridge/`): WebSocket server with token auth, project
  registry (local/SSH), `rg` file search, AI adapter, and backup-first diff
  writer. Runs inside the IDE or standalone (`dist/bridge.cjs`).
- **Browser extension** (`chrome-extension/`, MV3): runs on `localhost` /
  `127.0.0.1` automatically and on custom LAN/staging tabs when you click the
  toolbar icon.

## Quick start (local dev — 30 seconds)

1. Install **Pointedit** from the
   [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=Harasya.pointedit)
   or [Open VSX](https://open-vsx.org/extension/harasya/pointedit)
   (Cursor, Windsurf, VSCodium)
   and open your web project folder. The bridge starts automatically on
   `127.0.0.1:47611`.
2. Download `pointedit-chrome-extension-0.2.14.zip` from
   [GitHub Releases](https://github.com/harasya/pointedit/releases/tag/v0.2.14),
   unzip it, and load unpacked in Chrome/Chromium (`chrome://extensions` →
   Developer mode → **Load unpacked**). (Cursor/VSCodium/Windsurf users can
   also grab `pointedit-0.2.14.vsix` from the same release.)
3. Configure your AI backend via VS Code settings (`pointedit.aiBackend`,
   `pointedit.aiBaseUrl`, `pointedit.aiModel`) or the gear (**⚙**) icon in the
   chatroom.
4. Open `http://localhost:<port>` → click the **Pointedit** toolbar icon → click
   a section **Chat** badge → choose **Edit** or **Explain** → **Send**.

## Advanced: IDE Remote-SSH + tunnel

1. Open VS Code / Antigravity → Remote-SSH to your server → open the project
   folder.
2. Forward port `47611` in the **Ports** panel (`+ Forward a Port` → `47611`,
   host `127.0.0.1`). Verify locally:
   ```bash
   curl -s http://127.0.0.1:47611/handshake   # {"token":"..."}
   ```
3. Open your dev URL, click the Pointedit toolbar icon (`activeTab` injects on
   demand for custom LAN hosts), and approve diffs as usual.

See [`docs/Setup.md`](docs/Setup.md) for standalone bridge services and macOS
LaunchAgent tunnel options.

## Settings (gear in chatroom)

Click **⚙** in the chatroom header to configure bridge host/port, projects (ID,
URL pattern, root, optional SSH host/path), SSH allowlist, AI backend, API key,
base URL, model, and custom command.

- Host/port are stored locally in `chrome.storage.local`.
- Project/SSH/AI settings sync with the bridge `config.json` via WebSocket
  (`config:get` / `config:save`).
- Project selection in the chatroom dropdown is per-tab and overrides URL
  matching.

## Standalone bridge (without IDE)

```bash
npm run build:bridge
node dist/bridge.cjs /path/to/workspace-or-config.json
```

`config.json` accepts `projects`, `sshAllowlist`, `aiBackend`, `aiBaseUrl`,
`aiModel`, `aiCommand`, `apiKey`, and `backupDir`. `OPENAI_API_KEY` is used by
the HTTP backend when set.

## Development

```bash
npm install
npm run typecheck        # tsc --noEmit
npm run build            # bundles dist/extension.js (VS Code extension)
npm run build:chrome     # bundles background/content/options to chrome-extension/
npm run build:bridge     # bundles dist/bridge.cjs (standalone bridge)
npm test                 # builds and runs all tests under test/
npm run bridge -- /path/to/workspace-or-config.json
```

## Status

Core logic, protocol, security checks, and tests pass (`npm test`). See
[`docs/Plan.md`](docs/Plan.md) for roadmap items and known limitations.
