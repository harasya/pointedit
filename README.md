# Pointedit

Inspect page sections on `localhost`, attach a chat instruction, and let AI propose a unified diff. Files are only written after you approve.

## Components

- VS Code extension (`src/`, `media/`): runs the bridge, opens the panel, shows proposals, applies approved diffs.
- Bridge (`src/bridge/`): WebSocket server on `127.0.0.1` with token auth, project registry (local/SSH), candidate file search, AI adapter, diff apply with backup.
- Chrome MV3 extension (`chrome-extension/`): injects on localhost pages, heuristically outlines sections, adds a Chat badge per section, forwards requests to the bridge.

## Commands

```bash
npm install
npx tsc --noEmit
npm run build            # bundles dist/extension.js
npx esbuild test/core.test.ts --bundle --platform=node --format=esm \
  --outfile=dist/core.test.mjs && node --test dist/core.test.mjs
npx esbuild chrome-extension/background.ts --bundle --format=iife \
  --outfile=chrome-extension/background.js
npx esbuild chrome-extension/content.ts --bundle --format=iife \
  --outfile=chrome-extension/content.js
```

## Configuration

VS Code settings:

- `pointedit.projects`: `[{ "id", "urlPattern", "root", "ssh": { "host", "path" } }]`
- `pointedit.sshAllowlist`: allowed SSH hosts.

AI adapter uses `OPENAI_API_KEY` + optional `OPENAI_BASE_URL` / `POINTEDIT_MODEL`, or falls back to `opencode run --format json`.

## Status

Phase 1 skeleton: core logic + tests pass. Not yet tested end-to-end in real VS Code or Chrome; AI and SSH paths untested live. Next phase described in `docs/Plan.md`.
