// Browser Manager — registro de navegadores disponíveis.
// Não dispara processos no Worker; apenas mantém o catálogo e ordem de fallback.

import type { BrowserDefinition } from "./types";

export const DEFAULT_BROWSERS: BrowserDefinition[] = [
  { slug: "chrome", name: "Google Chrome", engine: "chromium", enabled: true },
  { slug: "chromium", name: "Chromium", engine: "chromium", enabled: true },
  { slug: "firefox", name: "Firefox", engine: "firefox", enabled: true },
];

export function pickBrowser(
  preferred: string | undefined,
  catalog: BrowserDefinition[] = DEFAULT_BROWSERS,
): BrowserDefinition | null {
  const active = catalog.filter((b) => b.enabled);
  if (!active.length) return null;
  if (preferred) {
    const hit = active.find((b) => b.slug === preferred);
    if (hit) return hit;
  }
  return active[0];
}

export function fallbackChain(
  preferred: string | undefined,
  catalog: BrowserDefinition[] = DEFAULT_BROWSERS,
): BrowserDefinition[] {
  const first = pickBrowser(preferred, catalog);
  const rest = catalog.filter((b) => b.enabled && b.slug !== first?.slug);
  return first ? [first, ...rest] : rest;
}
