import type { ProjectConfig } from "./protocol";

export function findProject(
  configs: ProjectConfig[],
  url: string,
): ProjectConfig | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  for (const cfg of configs) {
    if (matches(cfg.urlPattern, u)) return cfg;
  }
  return null;
}

function matches(pattern: string, u: URL): boolean {
  if (pattern === u.host || pattern === u.origin) return true;
  if (pattern.startsWith("http://") || pattern.startsWith("https://")) {
    let base: URL;
    try {
      base = new URL(pattern);
    } catch {
      return false;
    }
    if (base.origin !== u.origin) return false;
    const prefix = base.pathname.replace(/\/$/, "");
    return prefix === "" || u.pathname === prefix ||
      u.pathname.startsWith(`${prefix}/`);
  }
  return u.hostname === pattern;
}

export function findProjectById(
  configs: ProjectConfig[],
  id: string,
): ProjectConfig | null {
  return configs.find((c) => c.id === id) ?? null;
}

export function resolveProject(
  configs: ProjectConfig[],
  idOrUrl: string,
): ProjectConfig | null {
  return findProjectById(configs, idOrUrl) ?? findProject(configs, idOrUrl);
}

export function validateSshHost(host: string, allowlist: string[]): boolean {
  return /^[a-zA-Z0-9._-]+$/.test(host) && allowlist.includes(host);
}
