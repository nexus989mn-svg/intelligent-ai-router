// Plugin Manager — carrega novas ferramentas como plugins sem alterar o core.

import type { ToolDefinition } from "./types";

export interface PluginManifest {
  slug: string;
  name: string;
  version: string;
  tools?: ToolDefinition[];
  capabilities?: string[];
}

const registry = new Map<string, PluginManifest>();

export function registerPlugin(manifest: PluginManifest) {
  registry.set(manifest.slug, manifest);
}

export function unregisterPlugin(slug: string) {
  registry.delete(slug);
}

export function listPlugins(): PluginManifest[] {
  return Array.from(registry.values());
}

export function collectPluginTools(): ToolDefinition[] {
  const out: ToolDefinition[] = [];
  for (const p of registry.values()) {
    if (p.tools) out.push(...p.tools);
  }
  return out;
}
