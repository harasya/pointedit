# Protocol

Transport: WebSocket at `ws://127.0.0.1:<port>/?token=<token>` (default port
`47611`). Before opening the socket, browser clients call
`GET http://127.0.0.1:<port>/handshake`; the bridge returns `{"token": "..."}`
if the request has no `Origin` or a `chrome-extension://` Origin (extension
Origins get CORS headers; other Origins get `403`).

WebSocket upgrade requires the token in the query string. Origin must be absent,
`vscode-webview://`, or `chrome-extension://`. Rejected sockets are destroyed
before upgrade.

## Client to server

- `{ "type": "ping" }` → server replies `pong`.
- `{ "type": "section:select", "url": string, "section": SectionInfo }` —
  forwarded to the IDE panel callback.
- `{ "type": "sections:list", "url": string, "sections": SectionInfo[] }` —
  forwarded to the IDE panel callback (section outline for preview).
- `{ "type": "chat:send", "request": ChatRequest }`
- `{ "type": "patch:apply", "request": { "proposalId": string, "projectId": string } }`
- `{ "type": "config:get" }`
- `{ "type": "config:save", "config": ConfigSaveRequest }`

```ts
interface SectionInfo {
  id: string;
  selector: string;
  classes: string[];
  tag: string;
  text: string;
  rect: { x: number; y: number; width: number; height: number };
  htmlSnippet: string;
}

interface ChatRequest {
  sectionId: string;
  selector: string;
  classes: string[];
  text: string;
  htmlSnippet: string;
  prompt: string;
  projectId: string; // config id OR URL/host matched by registry
  mode: "edit" | "explain";
}

interface ConfigSaveRequest {
  projects: ProjectConfig[]; // [{ id, urlPattern, root, ssh?: { host, path } }]
  sshAllowlist: string[];
  ai: {
    backend: string; // auto | http | opencode | antigravity | codex | custom
    baseUrl: string;
    model: string;
    command: string;
    apiKey?: string; // omitted/empty keeps existing key
  };
}
```

## Server to client

- `{ "type": "hello", "ok": true }` — sent right after upgrade.
- `{ "type": "pong" }`
- `{ "type": "error", "message": string }`
- `{ "type": "chat:reply", "text": string }` — plain-text answer (Explain mode,
  or Edit mode when the AI returned no diff).
- `{ "type": "patch:propose", "proposal": PatchProposal }`
- `{ "type": "patch:applied", "files": string[] }` — broadcast to all sockets.
- `{ "type": "config:data", "config": ConfigSnapshot }` — reply to
  `config:get`; after `config:save` it is broadcast to all sockets.
  `ConfigSnapshot` is the same as `ConfigSaveRequest` but `ai.hasApiKey`
  replaces `apiKey` (the key itself is never sent back).

```ts
interface PatchProposal {
  id: string;
  diff: string;
  files: string[];
  explanation: string;
  candidates: string[];
}
```

## Notes

- Invalid JSON or unknown types are rejected by `parseClientMessage`
  (`error: "bad message"`). `parseConfigSave` validates project fields, backend
  enum, and string length limits before anything is saved.
- `projectId` is resolved by config id first, then by URL/host pattern.
- Candidates are capped at 20 files; search terms shorter than 3 chars are skipped.
- Explain mode calls the AI without diff instructions and returns text only;
  `parseReply(text, "explain")` never turns the reply into a proposal.

## Browser extension internal messages

Not part of the bridge protocol; handled by `chrome-extension/background.ts`
and the content script.

- Page/content → background: `bridge:send` (bridge message payload),
  `bridge:status` (returns `{ host, port, connected, projects }`),
  `bridge:reconnect`, `open:options` (opens settings window).
- Background → content: `bridge:status` broadcast, `config:projects` (updated
  project list from bridge `config:data`), `chat:reply`, `patch:propose`,
  `patch:applied`, `error`.
- Content script → background: `sections:list` forwarded to the bridge.
