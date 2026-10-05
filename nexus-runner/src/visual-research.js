import { chromium } from "playwright";

const SEARCH_LIMIT = 6;
const MIN_WIDTH = 240;
const MIN_HEIGHT = 180;

function clean(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 220);
}

function searchUrls(query) {
  const encoded = encodeURIComponent(query);
  return [
    { source: "pinterest", url: `https://www.pinterest.com/search/pins/?q=${encoded}` },
    { source: "bing-images", url: `https://www.bing.com/images/search?q=${encoded}` },
  ];
}

async function collectVisibleImages(page, source, searchUrl, limit) {
  return page.locator("img").evaluateAll((images, args) => {
    const output = [];
    const seen = new Set();
    for (const image of images) {
      const rect = image.getBoundingClientRect();
      const src = image.currentSrc || image.src || "";
      const title = (image.alt || image.getAttribute("aria-label") || image.closest("a")?.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
      if (!src || src.startsWith("data:image/svg") || rect.width < args.minWidth || rect.height < args.minHeight) continue;
      if (!title || /^(image|pin|pinterest|bing)$/i.test(title) || seen.has(src)) continue;
      const anchor = image.closest("a");
      output.push({ source: args.source, imageUrl: src, pageUrl: anchor?.href || args.searchUrl, title: title.slice(0, 220) });
      seen.add(src);
      if (output.length >= args.limit) break;
    }
    return output;
  }, { source, searchUrl, limit, minWidth: MIN_WIDTH, minHeight: MIN_HEIGHT });
}

async function downloadAsDataUrl(item) {
  try {
    const response = await fetch(item.imageUrl, { headers: { Accept: "image/*", "User-Agent": "Mozilla/5.0" } });
    const mime = response.headers.get("content-type") || "";
    if (!response.ok || !mime.startsWith("image/")) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length < 12_000 || bytes.length > 5_000_000) return null;
    return { ...item, mime, bytes: bytes.length, imageData: `data:${mime};base64,${bytes.toString("base64")}` };
  } catch {
    return null;
  }
}

export async function researchVisualReferences(input) {
  const query = clean(input?.query);
  const niche = clean(input?.niche);
  const kind = clean(input?.kind);
  if (!query || !niche || !kind) throw new Error("query, niche e kind são obrigatórios");

  let browser;
  try {
    browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
    const context = await browser.newContext({ viewport: { width: 1365, height: 1100 }, locale: "pt-BR" });
    const page = await context.newPage();
    const candidates = [];
    for (const target of searchUrls(query)) {
      if (candidates.length >= SEARCH_LIMIT * 2) break;
      await page.goto(target.url, { waitUntil: "domcontentloaded", timeout: 45_000 }).catch(() => null);
      await page.waitForTimeout(2500);
      await page.mouse.wheel(0, 1600).catch(() => null);
      await page.waitForTimeout(1200);
      const found = await collectVisibleImages(page, target.source, target.url, SEARCH_LIMIT * 2).catch(() => []);
      candidates.push(...found);
    }
    const unique = [...new Map(candidates.map((item) => [item.imageUrl, item])).values()];
    const downloaded = await Promise.all(unique.slice(0, 12).map(downloadAsDataUrl));
    const references = downloaded.filter(Boolean).slice(0, SEARCH_LIMIT);
    if (references.length < 3) throw new Error(`visual_references_insufficient:${references.length}`);
    return { query, niche, kind, references };
  } finally {
    await browser?.close().catch(() => {});
  }
}