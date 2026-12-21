// Standalone bridge for browser-only use (no VS Code).
// Usage: npm run bridge -- [config.json|workspace-root]
import { readFileSync } from "node:fs";
import { chmod, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { startBridge } from "./host";
import type { AiBackend } from "./ai";
import {
  parseProjectConfigs,
  type ConfigSnapshot,
  type ProjectConfig,
} from "./protocol";

interface FileConfig {
  projects?: unknown;
  sshAllowlist?: string[];
  aiBackend?: AiBackend;
  aiBaseUrl?: string;
  aiModel?: string;
  aiCommand?: string;
  apiKey?: string;
  backupDir?: string;
}

function loadConfig(arg: string | undefined): {
  cfg: FileConfig;
  filePath: string;
} {
  if (!arg) return { cfg: {}, filePath: "" };
  try {
    return {
      cfg: JSON.parse(readFileSync(arg, "utf8")) as FileConfig,
      filePath: arg,
    };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "EISDIR" || code === "ENOENT") {
      // Treat the argument as a workspace folder.
      return {
        cfg: {
          projects: [
            { id: "workspace", urlPattern: "localhost", root: arg },
          ],
        },
        filePath: "",
      };
    }
    throw err;
  }
}

async function main() {
  const arg = process.argv[2];
  const { cfg, filePath } = loadConfig(arg);
  const projects: ProjectConfig[] = parseProjectConfigs(cfg.projects) ??
    (arg ? [{ id: "workspace", urlPattern: "localhost", root: arg }] : []);
  if (projects.length === 0) {
    console.error("No projects. Pass a config json or workspace folder.");
    process.exit(1);
  }
  const sshAllowlist = cfg.sshAllowlist ?? [];
  const backupDir = cfg.backupDir ?? join(process.cwd(), ".pointedit-backup");
  const getAiConfig = () => ({
    apiKey: cfg.apiKey?.trim() || process.env.OPENAI_API_KEY,
    baseUrl: cfg.aiBaseUrl,
    model: cfg.aiModel,
    backend: cfg.aiBackend ?? "auto",
    command: cfg.aiCommand,
  });
  const snapshot = (): ConfigSnapshot => ({
    projects,
    sshAllowlist,
    ai: {
      backend: cfg.aiBackend ?? "auto",
      baseUrl: cfg.aiBaseUrl ?? "",
      model: cfg.aiModel ?? "",
      command: cfg.aiCommand ?? "",
      hasApiKey: Boolean(
        cfg.apiKey?.trim() || process.env.OPENAI_API_KEY,
      ),
    },
  });
  const bridge = await startBridge({
    port: 47611,
    projects,
    sshAllowlist,
    backupDir,
    getAiConfig,
    getConfig: snapshot,
    saveConfig: async (next) => {
      if (!filePath) {
        throw new Error("start bridge with a config.json path to save settings");
      }
      const key = next.ai.apiKey?.trim();
      if (key) cfg.apiKey = key;
      projects.splice(0, projects.length, ...next.projects);
      cfg.projects = projects;
      sshAllowlist.splice(0, sshAllowlist.length, ...next.sshAllowlist);
      cfg.sshAllowlist = sshAllowlist;
      cfg.aiBackend = next.ai.backend as AiBackend;
      cfg.aiBaseUrl = next.ai.baseUrl;
      cfg.aiModel = next.ai.model;
      cfg.aiCommand = next.ai.command;
      await writeFile(filePath, JSON.stringify(cfg, null, 2) + "\n", "utf8");
      await chmod(filePath, 0o600).catch(() => {});
      return snapshot();
    },
  });
  console.log(`Pointedit bridge on 127.0.0.1:${bridge.port}`);
  console.log(`Projects: ${projects.map((p) => `${p.id} -> ${p.root}`).join(", ")}`);
  console.log("Load chrome-extension/ unpacked in your browser and click its icon.");
  const stop = () => {
    void bridge.close().then(() => process.exit(0));
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
