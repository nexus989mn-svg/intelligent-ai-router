// Tool Engine — registry padrão de ferramentas de design/edição.
// Tabela nexus_tools pode sobrescrever/estender este catálogo.

import type { ToolDefinition } from "./types";

export const DEFAULT_TOOLS: ToolDefinition[] = [
  { slug: "adobe_express", name: "Adobe Express", category: "design", preferredBrowser: "chrome", enabled: true },
  { slug: "vistacreate", name: "VistaCreate", category: "design", preferredBrowser: "chrome", enabled: true },
  { slug: "kittl", name: "Kittl", category: "design", preferredBrowser: "chromium", enabled: true },
  { slug: "ms_designer", name: "Microsoft Designer", category: "design", preferredBrowser: "chrome", enabled: true },
  { slug: "photopea", name: "Photopea", category: "edit", preferredBrowser: "chromium", enabled: true },
  { slug: "pixlr", name: "Pixlr", category: "edit", preferredBrowser: "chromium", enabled: true },
  { slug: "desygner", name: "Desygner", category: "design", preferredBrowser: "chrome", enabled: true },
  { slug: "figma", name: "Figma", category: "design", preferredBrowser: "chrome", enabled: true },
  { slug: "canva", name: "Canva", category: "design", preferredBrowser: "chrome", enabled: true },
];

export function findTool(slug: string, catalog: ToolDefinition[] = DEFAULT_TOOLS) {
  return catalog.find((t) => t.slug === slug) ?? null;
}

export function toolsByCategory(category: string, catalog: ToolDefinition[] = DEFAULT_TOOLS) {
  return catalog.filter((t) => t.enabled && t.category === category);
}
