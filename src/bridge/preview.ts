import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import {
  parseSectionInfo,
  type ProjectConfig,
  type SectionInfo,
} from "./protocol";
import { findProject } from "./projectRegistry";
import {
  buildClickPrepScript,
  buildPickScript,
  SECTION_SCRIPT,
} from "./previewScripts";

const TABLET = { width: 768, height: 1024, mobile: true };
const MOBILE = { width: 390, height: 844, mobile: true };
const CHROME_BIN = "google-chrome-stable";

export interface PreviewOptions {
  desktopWidth?: number;
  desktopHeight?: number;
}

function clampDim(value: number | undefined, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(320, Math.min(4000, Math.round(value as number)));
}

export type ViewportMode = "desktop" | "tablet" | "mobile";

export interface PreviewResult {
  image: string;
  width: number;
  height: number;
  sections: SectionInfo[];
  url: string;
}

export interface Preview {
  open(
    url: string,
    viewport?: ViewportMode,
    projects?: ProjectConfig[],
  ): Promise<PreviewResult>;
  pick(x: number, y: number): Promise<SectionInfo | null>;
  click(x: number, y: number): Promise<PreviewResult | null>;
  reload(): Promise<PreviewResult | null>;
  start(): Promise<void>;
  isRunning(): boolean;
  close(): void;
}

// ponytail: one headless Chrome + one tab, desktop viewport only; add device
// emulation or multi-tab when mobile preview is actually requested.
export function createPreview(opts: PreviewOptions = {}): Preview {
  const DESKTOP = {
    width: clampDim(opts.desktopWidth, 1440),
    height: clampDim(opts.desktopHeight, 900),
    mobile: false,
  };
  let child: ChildProcess | null = null;
  let ws: WebSocket | null = null;
  let sessionId = "";
  let seq = 0;
  const pending = new Map<
    number,
    { method: string; resolve: (v: unknown) => void; reject: (e: Error) => void }
  >();
  let loadWaiter: (() => void) | null = null;
  let profileDir = "";
  let launchPromise: Promise<void> | null = null;
  let openQueue: Promise<void> = Promise.resolve();

  function send(method: string, params: Record<string, unknown> = {}) {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error("preview browser not running"));
    }
    const id = ++seq;
    return new Promise<unknown>((resolve, reject) => {
      pending.set(id, { method, resolve, reject });
      ws?.send(
        JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }),
      );
    });
  }

  function launch(): Promise<void> {
    if (isRunning()) return Promise.resolve();
    if (launchPromise) return launchPromise;
    launchPromise = launchOnce()
      .catch((err) => {
        close();
        throw err;
      })
      .finally(() => {
        launchPromise = null;
      });
    return launchPromise;
  }

  function launchOnce(): Promise<void> {
    profileDir = mkdtempSync(join(tmpdir(), "pointedit-chrome-"));
    const proc = spawn(
      CHROME_BIN,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--no-first-run",
        "--hide-scrollbars",
        "--remote-debugging-port=0",
        `--user-data-dir=${profileDir}`,
        `--window-size=${DESKTOP.width},${DESKTOP.height}`,
        "about:blank",
      ],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
    child = proc;
    return new Promise((resolve, reject) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      };
      timer = setTimeout(
        () => fail(new Error("browser launch timeout")),
        30000,
      );
      let buf = "";
      let found = false;
      proc.stderr?.on("data", (chunk: Buffer) => {
        if (found || settled) return;
        buf += chunk.toString();
        const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
        if (!m) return;
        found = true;
        connect(m[1]).then(done, fail);
      });
      proc.once("error", fail);
      proc.once("exit", () => fail(new Error("browser exited early")));
    });
  }

  async function connect(url: string): Promise<void> {
    const sock = new WebSocket(url);
    ws = sock;
    sock.on("message", (data) => {
      const msg = JSON.parse(String(data));
      if (
        msg.method === "Page.loadEventFired" &&
        (!sessionId || msg.sessionId === sessionId) &&
        loadWaiter
      ) {
        const done = loadWaiter;
        loadWaiter = null;
        done();
      }
      if (typeof msg.id === "number") {
        const entry = pending.get(msg.id);
        if (!entry) return;
        pending.delete(msg.id);
        if (msg.error) {
          entry.reject(
            new Error(`${entry.method}: ${msg.error.message ?? "cdp error"}`),
          );
        }
        else entry.resolve(msg.result);
      }
    });
    sock.on("close", () => {
      ws = null;
      sessionId = "";
      for (const entry of pending.values()) {
        entry.reject(new Error("browser closed"));
      }
      pending.clear();
    });
    await new Promise<void>((resolve, reject) => {
      sock.once("open", () => resolve());
      sock.once("error", reject);
    });
    const target = (await send("Target.createTarget", { url: "about:blank" })) as {
      targetId: string;
    };
    const attached = (await send("Target.attachToTarget", {
      targetId: target.targetId,
      flatten: true,
    })) as { sessionId: string };
    sessionId = attached.sessionId;
    await send("Page.enable");
    await send("Runtime.enable");
    await send("Network.enable");
    await send("Network.setCacheDisabled", { cacheDisabled: true });
    await send("Emulation.setDeviceMetricsOverride", {
      width: DESKTOP.width,
      height: DESKTOP.height,
      deviceScaleFactor: 1,
      mobile: DESKTOP.mobile,
    });
  }

  function open(
    url: string,
    viewport: ViewportMode = "desktop",
    projects: ProjectConfig[] = [],
  ): Promise<PreviewResult> {
    const result = openQueue.then(() => openOnce(url, viewport, projects));
    openQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async function openOnce(
    url: string,
    viewport: ViewportMode = "desktop",
    projects: ProjectConfig[] = [],
  ): Promise<PreviewResult> {
    const parsed = checkLocalUrl(url, projects);
    const metrics =
      viewport === "mobile"
        ? MOBILE
        : viewport === "tablet"
          ? TABLET
          : DESKTOP;
    await launch();
    await send("Emulation.setDeviceMetricsOverride", {
      width: metrics.width,
      height: metrics.height,
      deviceScaleFactor: 1,
      mobile: metrics.mobile,
    });
    const loaded = new Promise<void>((resolve) => {
      loadWaiter = resolve;
      setTimeout(() => {
        if (loadWaiter === resolve) loadWaiter = null;
        resolve();
      }, 15000);
    });
    await send("Page.navigate", { url: parsed.href });
    await loaded;
    for (let i = 0; i < 16; i++) {
      const check = (await send("Runtime.evaluate", {
        expression:
          "location.href !== 'about:blank' && document.readyState === 'complete' && (document.body?.innerText.trim().length ?? 0) > 0",
        returnByValue: true,
      })) as { result?: { value?: boolean } };
      if (check.result?.value) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    await warmPage(metrics.height);
    const evalOut = (await send("Runtime.evaluate", {
      expression: SECTION_SCRIPT,
      returnByValue: true,
    })) as { result?: { value?: string } };
    const parsedEval = JSON.parse(
      evalOut.result?.value ?? '{"height":0,"sections":[]}',
    ) as { height?: number; sections?: SectionInfo[] };
    const captureHeight = Math.max(
      metrics.height,
      parsedEval.height ?? metrics.height,
    );
    const href = await currentHref();
    return {
      image: await captureShot(metrics.width, captureHeight),
      width: metrics.width,
      height: captureHeight,
      sections: parsedEval.sections ?? [],
      url: href || parsed.href,
    };
  }

  async function currentHref(): Promise<string> {
    const out = (await send("Runtime.evaluate", {
      expression: "location.href",
      returnByValue: true,
    })) as { result?: { value?: string } };
    return typeof out.result?.value === "string" ? out.result.value : "";
  }

  async function pick(x: number, y: number): Promise<SectionInfo | null> {
    if (!isRunning() || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    const out = (await send("Runtime.evaluate", {
      expression: buildPickScript(x, y),
      returnByValue: true,
    })) as { result?: { value?: string } };
    const raw = out.result?.value;
    if (!raw) return null;
    try {
      return parseSectionInfo(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  async function captureShot(width: number, height: number): Promise<string> {
    const shot = (await send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width, height, scale: 1 },
    })) as { data: string };
    return `data:image/png;base64,${shot.data}`;
  }

  async function warmPage(viewportHeight: number) {
    await send("Runtime.evaluate", {
      expression:
        "(() => { const r = document.documentElement; if (!window.__peScrollPrev) window.__peScrollPrev = r.style.scrollBehavior; r.style.scrollBehavior = 'auto'; return true; })()",
      returnByValue: true,
    });
    await send("Runtime.evaluate", {
      expression: "document.fonts ? document.fonts.ready.then(() => true) : true",
      awaitPromise: true,
      returnByValue: true,
    });
    const step = Math.max(200, Math.floor(viewportHeight * 0.85));
    let reachedBottom = false;
    for (let i = 0; i < 60; i++) {
      const out = (await send("Runtime.evaluate", {
        expression:
          "Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0)",
        returnByValue: true,
      })) as { result?: { value?: number } };
      const height = Math.min(out.result?.value ?? viewportHeight, 30000);
      const y = i * step;
      if (y > height) break;
      await send("Runtime.evaluate", {
        expression: `window.scrollTo(0, ${y})`,
        returnByValue: true,
      });
      await new Promise((r) => setTimeout(r, 160));
      if (y + viewportHeight >= height) {
        await new Promise((r) => setTimeout(r, 300));
        reachedBottom = true;
        break;
      }
    }
    if (!reachedBottom) {
      await send("Runtime.evaluate", {
        expression:
          "window.scrollTo(0, document.documentElement.scrollHeight)",
        returnByValue: true,
      });
      await new Promise((r) => setTimeout(r, 350));
    }
    for (let i = 0; i < 25; i++) {
      const pending = (await send("Runtime.evaluate", {
        expression:
          "Array.from(document.images).some((img) => !img.complete && Boolean(img.currentSrc || img.src))",
        returnByValue: true,
      })) as { result?: { value?: boolean } };
      if (!pending.result?.value) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    await new Promise((r) => setTimeout(r, 400));
    await send("Runtime.evaluate", {
      expression: "window.scrollTo(0, 0)",
      returnByValue: true,
    });
    await new Promise((r) => setTimeout(r, 400));
    await send("Runtime.evaluate", {
      expression:
        "(() => { const r = document.documentElement; r.style.scrollBehavior = window.__peScrollPrev || ''; delete window.__peScrollPrev; return true; })()",
      returnByValue: true,
    });
  }

  async function snapshot(
    width: number,
    height: number,
  ): Promise<PreviewResult> {
    await warmPage(height);
    const evalOut = (await send("Runtime.evaluate", {
      expression: SECTION_SCRIPT,
      returnByValue: true,
    })) as { result?: { value?: string } };
    const parsedEval = JSON.parse(
      evalOut.result?.value ?? '{"height":0,"sections":[]}',
    ) as { height?: number; sections?: SectionInfo[] };
    const captureHeight = Math.max(height, parsedEval.height ?? height);
    return {
      image: await captureShot(width, captureHeight),
      width,
      height: captureHeight,
      sections: parsedEval.sections ?? [],
      url: await currentHref(),
    };
  }

  async function click(x: number, y: number): Promise<PreviewResult | null> {
    if (!isRunning() || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    const out = (await send("Runtime.evaluate", {
      expression: buildClickPrepScript(x, y),
      returnByValue: true,
    })) as { result?: { value?: string } };
    const raw = out.result?.value;
    if (!raw || raw === "null") return null;
    let point: { x?: unknown; y?: unknown };
    try {
      point = JSON.parse(raw) as { x?: unknown; y?: unknown };
    } catch {
      return null;
    }
    const vx = typeof point.x === "number" ? point.x : NaN;
    const vy = typeof point.y === "number" ? point.y : NaN;
    if (!Number.isFinite(vx) || !Number.isFinite(vy)) return null;
    const loaded = new Promise<void>((resolve) => {
      loadWaiter = resolve;
      setTimeout(() => {
        if (loadWaiter === resolve) loadWaiter = null;
        resolve();
      }, 1200);
    });
    await send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: vx,
      y: vy,
      button: "left",
      clickCount: 1,
    });
    await send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: vx,
      y: vy,
      button: "left",
      clickCount: 1,
    });
    await loaded;
    const metrics = (await send("Runtime.evaluate", {
      expression: "({ w: innerWidth, h: innerHeight })",
      returnByValue: true,
    })) as { result?: { value?: { w?: number; h?: number } } };
    const width = metrics.result?.value?.w ?? DESKTOP.width;
    const height = metrics.result?.value?.h ?? DESKTOP.height;
    return snapshot(width, height);
  }

  async function reload(): Promise<PreviewResult | null> {
    if (!isRunning()) return null;
    const result = openQueue.then(async () => {
      const loaded = new Promise<void>((resolve) => {
        loadWaiter = resolve;
        setTimeout(() => {
          if (loadWaiter === resolve) loadWaiter = null;
          resolve();
        }, 15000);
      });
      await send("Page.reload", { ignoreCache: true });
      await loaded;
      const metrics = (await send("Runtime.evaluate", {
        expression: "({ w: innerWidth, h: innerHeight })",
        returnByValue: true,
      })) as { result?: { value?: { w?: number; h?: number } } };
      const width = metrics.result?.value?.w ?? DESKTOP.width;
      const height = metrics.result?.value?.h ?? DESKTOP.height;
      return snapshot(width, height);
    });
    openQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  function start(): Promise<void> {
    return launch();
  }

  function isRunning(): boolean {
    return Boolean(ws && ws.readyState === WebSocket.OPEN && sessionId);
  }

  function close(): void {
    ws?.close();
    ws = null;
    sessionId = "";
    if (child && child.exitCode === null) child.kill();
    child = null;
    if (profileDir) {
      try {
        rmSync(profileDir, { recursive: true, force: true, maxRetries: 5 });
      } catch {
        // Chrome may still be flushing its profile; temp dir is disposable.
      }
    }
    profileDir = "";
  }

  return { open, pick, click, reload, start, isRunning, close };
}

export function checkLocalUrl(
  raw: string,
  projects: ProjectConfig[] = [],
): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("invalid url");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("only http(s) urls allowed");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host !== "localhost" && host !== "127.0.0.1" && host !== "::1") {
    // [::1].hostname stays bracketed in WHATWG URL.
    if (!findProject(projects, url.href)) {
      throw new Error("only localhost or mapped project urls allowed");
    }
  }
  return url;
}
