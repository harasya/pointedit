# Setup

Architecture in one line: the browser extension cannot read/write project files
or spawn processes, so a **bridge** process on the machine that owns the project
does the file search, AI call, and file writes. The browser extension only talks
to `127.0.0.1:47611` over WebSocket/HTTP.

## Recommended: IDE Remote-SSH owns the bridge and port forward

Daily flow:

1. Open VS Code / Antigravity IDE → Remote-SSH to the server → open the project
   folder. The Pointedit extension activates on startup (`onStartupFinished`) and
   starts the bridge on the server's `127.0.0.1:47611`.
2. Forward port `47611` from the server to the local machine. Many IDEs do not
   auto-detect a bridge port; open the **Ports** panel once and click
   `+ Forward a Port` → `47611` (host `127.0.0.1`). Verify on the local machine:
   ```bash
   curl -s http://127.0.0.1:47611/handshake   # {"token":"..."}
   ```
   The forward is remembered per remote host; repeat only if the Ports entry is
   removed or the IDE never forwarded it.
3. Browser extension → gear → host `127.0.0.1`, port `47611` → status
   **Bridge on** (defaults already match).

No `ssh -N -L`, no launchd, no terminal needed day to day.

## Browser extension: install once, update by rsync

When the extension folder lives on the server:

```bash
rsync -av --delete \
  harasya@192.168.10.102:/mnt/external-data/projects/debug-webview/chrome-extension/ \
  ~/pointedit-chrome-extension/
```

Then in the browser: `chrome://extensions` (or `dia://extensions`) → developer
mode → **Load unpacked** → `~/pointedit-chrome-extension`. After code changes,
rerun rsync, click **Reload** on the extension, refresh the target page.

Settings live behind the gear button in the chatroom header, not in the
browser's extension management page.

## Optional: always-on bridge without opening the IDE

Only needed if the IDE is closed. Do NOT run both: if a service already owns
`47611`, the IDE starts its bridge on the next free port (47612+) and the
browser extension (configured to `47611`) talks to the service instead. Pick one.

The standalone bridge (`dist/bridge.cjs`) reads a config file with `projects`,
`ai*`, `apiKey`, `backupDir`.

### systemd user service (Linux server)

```bash
cd /mnt/external-data/projects/debug-webview
npm run build:bridge   # regenerate dist/bridge.cjs after code changes

cat > ~/.config/systemd/user/pointedit-bridge.service <<'UNIT'
[Unit]
Description=Pointedit bridge (standalone)
After=network.target

[Service]
Type=simple
WorkingDirectory=/mnt/external-data/projects/debug-webview
ExecStart=/home/harasya/.local/bin/node dist/bridge.cjs /home/harasya/pointedit/config.json
Restart=always
RestartSec=3

[Install]
WantedBy=default.target
UNIT

systemctl --user daemon-reload
systemctl --user enable --now pointedit-bridge
loginctl enable-linger $USER   # keep running after SSH logout
```

Check: `systemctl --user status pointedit-bridge`,
`curl -s http://127.0.0.1:47611/handshake`.
Disable when going back to the IDE-owned bridge:
`systemctl --user disable --now pointedit-bridge`.

### SSH tunnel auto-start (macOS LaunchAgent)

Only needed if the IDE port forward is not used. Requires passwordless SSH
key auth to the server.

```bash
mkdir -p ~/Library/LaunchAgents
cat > ~/Library/LaunchAgents/com.harasya.pointedit-tunnel.plist <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"
  "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.harasya.pointedit-tunnel</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/ssh</string>
    <string>-N</string>
    <string>-T</string>
    <string>-o</string><string>ExitOnForwardFailure=yes</string>
    <string>-o</string><string>ServerAliveInterval=30</string>
    <string>-o</string><string>ServerAliveCountMax=3</string>
    <string>-L</string><string>47611:127.0.0.1:47611</string>
    <string>harasya@192.168.10.102</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>/tmp/pointedit-tunnel.log</string>
  <key>StandardErrorPath</key><string>/tmp/pointedit-tunnel.err</string>
</dict>
</plist>
PLIST

plutil -lint ~/Library/LaunchAgents/com.harasya.pointedit-tunnel.plist   # must print OK
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.harasya.pointedit-tunnel.plist
```

Errors: `cat /tmp/pointedit-tunnel.err`. Unload:
`launchctl bootout gui/$(id -u) ~/Library/LaunchAgents/com.harasya.pointedit-tunnel.plist`.

Temporary alternative (keep terminal open):
`ssh -N -L 47611:127.0.0.1:47611 harasya@192.168.10.102`.

## Daily flow

1. Open the target page, click the Pointedit toolbar icon.
2. Click a section **Chat** badge; pick a project in the chatroom dropdown if
   needed (default Auto match URL).
3. **Edit**: Send → Approve writes the file (with backup). **Explain**: plain
   text answer only, no diff.

## Troubleshooting

- **`curl` on local machine prints nothing / `NO TUNNEL`** — port not forwarded.
  Check the IDE Ports panel or tunnel.
- **`curl` prints a token but extension says Bridge off** — check the gear
  host/port, then refresh the target tab so the content script reconnects.
- **Settings Save fails with "start bridge with a config.json path"** — the IDE
  bridge is running without a writable config file; start the standalone bridge
  with a config path or edit IDE settings instead.
- **Project not mapped** — pick the project in the chatroom dropdown or add a
  matching `urlPattern` in settings.
