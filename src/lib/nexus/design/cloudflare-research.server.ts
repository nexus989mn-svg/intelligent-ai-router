// Pesquisa visual real no mesmo Runner Chromium externo usado pelo Executor.
import { runBrowserActions, screenshotResult } from "@/lib/browser/external-runner.server";

type ResearchInput = { query: string; niche: string; kind: string };
type BrowserReference = {
  source: string;
  pageUrl: string;
  imageUrl: string;
  imageData: string;
  mime: string;
  title: string;
  bytes: number;
};

const SEARCH_LIMIT = 3;

function clean(value: unknown) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 220);
}

function searchUrls(query: string) {
  const encoded = encodeURIComponent(query);
  return [
    { source: "pinterest", url: `https://www.pinterest.com/search/pins/?q=${encoded}` },
    { source: "bing-images", url: `https://www.bing.com/images/search?q=${encoded}` },
  ];
}

export async function researchWithManagedBrowser(input: ResearchInput) {
  const query = clean(input.query);
  const niche = clean(input.niche);
  const kind = clean(input.kind);
  if (!query || !niche || !kind) throw new Error("query, niche e kind são obrigatórios");

  const searches = [
    `${query} ${niche} ${kind}`,
    `${niche} ${kind} identidade visual profissional`,
    `${niche} ${kind} editorial premium design`,
  ];
  const references: BrowserReference[] = [];
  for (let index = 0; index < searches.length; index += 1) {
    const target = searchUrls(searches[index])[0];
    const result = await runBrowserActions([
      { action: "navigate", url: target.url },
      { action: "wait", ms: 2_500 },
      { action: "content" },
      { action: "screenshot" },
    ]);
    const shot = screenshotResult(result.results);
    const image = shot?.image ?? "";
    const bytes = Math.floor(image.length * 0.75);
    if (!image || bytes < 12_000 || bytes > 5_000_000) continue;
    references.push({
      source: target.source,
      pageUrl: result.url ?? target.url,
      imageUrl: result.url ?? target.url,
      imageData: `data:image/png;base64,${image}`,
      mime: "image/png",
      title: `${niche} ${kind} — referência visual ${index + 1}`,
      bytes,
    });
  }
  if (references.length < SEARCH_LIMIT) throw new Error(`visual_references_insufficient:${references.length}`);
  return references;
}