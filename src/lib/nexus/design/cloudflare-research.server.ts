// Pesquisa visual real no mesmo navegador gerenciado usado pelo Executor.
import { openManagedBrowser } from "@/lib/browser/cloudflare.server";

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

const SEARCH_LIMIT = 6;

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

async function downloadImage(item: Omit<BrowserReference, "imageData" | "mime" | "bytes">): Promise<BrowserReference | null> {
  try {
    const response = await fetch(item.imageUrl, {
      headers: { Accept: "image/*", "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(15_000),
    });
    const mime = response.headers.get("content-type")?.split(";")[0] ?? "";
    if (!response.ok || !mime.startsWith("image/")) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength < 12_000 || bytes.byteLength > 5_000_000) return null;
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    }
    return { ...item, mime, bytes: bytes.byteLength, imageData: `data:${mime};base64,${btoa(binary)}` };
  } catch {
    return null;
  }
}

export async function researchWithManagedBrowser(input: ResearchInput) {
  const query = clean(input.query);
  const niche = clean(input.niche);
  const kind = clean(input.kind);
  if (!query || !niche || !kind) throw new Error("query, niche e kind são obrigatórios");

  const browser = await openManagedBrowser();
  let context: any = null;
  let page: any = null;
  try {
    context = await browser.newContext({ viewport: { width: 1365, height: 1100 }, locale: "pt-BR" });
    page = await context.newPage();
    const candidates: Omit<BrowserReference, "imageData" | "mime" | "bytes">[] = [];
    for (const target of searchUrls(query)) {
      if (candidates.length >= SEARCH_LIMIT * 2) break;
      await page.goto(target.url, { waitUntil: "domcontentloaded", timeout: 45_000 }).catch(() => null);
      await page.waitForTimeout(2_500);
      await page.mouse.wheel(0, 1_800).catch(() => null);
      await page.waitForTimeout(1_200);
      const found = await page.locator("img").evaluateAll((images: HTMLImageElement[], args: { source: string; searchUrl: string }) => {
        const output: { source: string; imageUrl: string; pageUrl: string; title: string }[] = [];
        const seen = new Set<string>();
        for (const image of images) {
          const rect = image.getBoundingClientRect();
          const src = image.currentSrc || image.src || "";
          const title = (image.alt || image.getAttribute("aria-label") || image.closest("a")?.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
          if (!src || src.startsWith("data:image/svg") || rect.width < 240 || rect.height < 180) continue;
          if (!title || /^(image|pin|pinterest|bing)$/i.test(title) || seen.has(src)) continue;
          output.push({ source: args.source, imageUrl: src, pageUrl: image.closest("a")?.href || args.searchUrl, title: title.slice(0, 220) });
          seen.add(src);
          if (output.length >= 12) break;
        }
        return output;
      }, target).catch(() => []);
      candidates.push(...found);
    }
    const unique = [...new Map(candidates.map((item) => [item.imageUrl, item])).values()];
    const downloaded = await Promise.all(unique.slice(0, 16).map(downloadImage));
    const references = downloaded.filter((item): item is BrowserReference => item !== null).slice(0, SEARCH_LIMIT);
    if (references.length < 3) throw new Error(`visual_references_insufficient:${references.length}`);
    return references;
  } finally {
    await page?.close().catch(() => null);
    await context?.close().catch(() => null);
    await browser.close().catch(() => null);
  }
}