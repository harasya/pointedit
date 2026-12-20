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
    return u.href.startsWith(pattern);
  }
  return u.hostname === pattern || u.host.startsWith(pattern);
}

export function findProjectById(
  configs: ProjectConfig[],
  id: string,
): ProjectConfig | null {
  return configs.find((c) => c.id === id) ?? null;
}

export function validateSshHost(host: string, allowlist: string[]): boolean {
  return /^[a-zA-Z0-9._-]+$/.test(host) && allowlist.includes(host);
}
