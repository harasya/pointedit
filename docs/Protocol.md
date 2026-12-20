# Protocol

Transport: WebSocket at `ws://127.0.0.1:<port>/?token=<token>`.

## Client to server

- `{ "type": "ping" }` → server replies `pong`.
- `{ "type": "section:select", "url": string, "section": SectionInfo }` — currently ignored, reserved for preview mode.
- `{ "type": "chat:send", "request": ChatRequest }`
- `{ "type": "patch:apply", "request": { "proposalId": string, "projectId": string } }`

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
```

## Server to client

- `{ "type": "hello", "ok": true }`
- `{ "type": "pong" }`
- `{ "type": "error", "message": string }`
- `{ "type": "patch:propose", "proposal": PatchProposal }`
- `{ "type": "patch:applied", "files": string[] }`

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

- Invalid JSON or unknown types are silently dropped by `parseClientMessage`.
- `projectId` is resolved by config id first, then by URL/host pattern.
- Candidates are capped at 20 files; search terms shorter than 3 chars are skipped.
