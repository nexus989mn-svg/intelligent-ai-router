// Reference Engine — gera consultas para fontes de referência visual.
// Não executa fetch aqui; retorna URLs de pesquisa para o Executor.

import type { ReferenceItem } from "./types";

export type ReferenceSource = "pinterest" | "behance" | "dribbble" | "google_images";

export const SUPPORTED_SOURCES: ReferenceSource[] = [
  "pinterest",
  "behance",
  "dribbble",
  "google_images",
];

export function buildReferenceQueries(
  topic: string,
  sources: ReferenceSource[] = SUPPORTED_SOURCES,
): ReferenceItem[] {
  const q = encodeURIComponent(topic.trim());
  const map: Record<ReferenceSource, string> = {
    pinterest: `https://www.pinterest.com/search/pins/?q=${q}`,
    behance: `https://www.behance.net/search/projects?search=${q}`,
    dribbble: `https://dribbble.com/search/${q}`,
    google_images: `https://www.google.com/search?tbm=isch&q=${q}`,
  };
  return sources.map((s) => ({
    source: s,
    url: map[s],
    title: `${s}: ${topic}`,
    metadata: { kind: "search" },
  }));
}
