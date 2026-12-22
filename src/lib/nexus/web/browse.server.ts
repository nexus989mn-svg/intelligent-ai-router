// Navegação gratuita da Nexus (server-only).
// Busca: chaves gratuitas opcionais (Tavily, Brave, Jina) → DuckDuckGo (sem chave) → Wikipedia.
// Leitura: fetch direto + extração de texto → leitor r.jina.ai (grátis) para sites com JavaScript.
import { isMemberCall } from "../access.server";
import { htmlToText, isPublicUrl, parseDuckDuckGo, type SearchResult } from "./web";

const UA =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36 NexusIA/2";

async function timed(url: string, init: RequestInit = {}, ms = 12_000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, {
      ...init,
      signal: ctrl.signal,
      headers: {
        "User-Agent": UA,
        "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.7",
        ...(init.headers ?? {}),
      },
    });
  } finally {
    clearTimeout(t);
  }
}

async function tavily(q: string, n: number): Promise<SearchResult[]> {
  const key = isMemberCall() ? undefined : process.env.TAVILY_API_KEY;
  if (!key) return [];
  const r = await timed("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ api_key: key, query: q, max_results: n }),
  });
  if (!r.ok) return [];
  const j: any = await r.json();
  return (j.results ?? []).map((x: any) => ({
    title: x.title,
    url: x.url,
    snippet: x.content ?? "",
    source: "tavily",
  }));
}

async function brave(q: string, n: number): Promise<SearchResult[]> {
  const key = isMemberCall() ? undefined : process.env.BRAVE_SEARCH_API_KEY;
  if (!key) return [];
  const r = await timed(
    `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=${n}`,
    {
      headers: { Accept: "application/json", "X-Subscription-Token": key },
    },
  );
  if (!r.ok) return [];
  const j: any = await r.json();
  return (j.web?.results ?? []).map((x: any) => ({
    title: x.title,
    url: x.url,
    snippet: x.description ?? "",
    source: "brave",
  }));
}

async function jinaSearch(q: string, n: number): Promise<SearchResult[]> {
  const key = isMemberCall() ? undefined : process.env.JINA_API_KEY;
  if (!key) return [];
  const r = await timed(
    `https://s.jina.ai/${encodeURIComponent(q)}`,
    { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" } },
    20_000,
  );
  if (!r.ok) return [];
  const j: any = await r.json();
  return (j.data ?? []).slice(0, n).map((x: any) => ({
    title: x.title,
    url: x.url,
    snippet: x.description ?? "",
    source: "jina",
  }));
}

async function duckduckgo(q: string, n: number): Promise<SearchResult[]> {
  for (const base of ["https://html.duckduckgo.com/html/", "https://lite.duckduckgo.com/lite/"]) {
    try {
      const r = await timed(base, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `q=${encodeURIComponent(q)}&kl=br-pt`,
      });
      if (!r.ok) continue;
      const found = parseDuckDuckGo(await r.text(), n);
      if (found.length) return found;
    } catch {
      /* tenta o próximo */
    }
  }
  return [];
}

async function wikipedia(q: string, n: number): Promise<SearchResult[]> {
  const out: SearchResult[] = [];
  for (const lang of ["pt", "en"]) {
    try {
      const r = await timed(
        `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=${n}&srsearch=${encodeURIComponent(q)}`,
      );
      if (!r.ok) continue;
      const j: any = await r.json();
      for (const s of j.query?.search ?? []) {
        out.push({
          title: s.title,
          url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(s.title.replace(/ /g, "_"))}`,
          snippet: String(s.snippet ?? "").replace(/<[^>]+>/g, ""),
          source: "wikipedia",
        });
      }
      if (out.length) break;
    } catch {
      /* segue */
    }
  }
  return out.slice(0, n);
}

export async function webSearch(
  query: string,
  n = 6,
): Promise<{ results: SearchResult[]; engine: string; tried: string[] }> {
  const q = query.replace(/\s+/g, " ").trim().slice(0, 300);
  const tried: string[] = [];
  for (const [name, fn] of [
    ["tavily", tavily],
    ["brave", brave],
    ["jina", jinaSearch],
    ["duckduckgo", duckduckgo],
    ["wikipedia", wikipedia],
  ] as const) {
    tried.push(name);
    try {
      const results = (await fn(q, n)).filter((r) => isPublicUrl(r.url));
      if (results.length) return { results, engine: name, tried };
    } catch {
      /* próximo motor */
    }
  }
  return { results: [], engine: "none", tried };
}

export async function readPage(
  url: string,
  maxChars = 12_000,
): Promise<{ ok: boolean; url: string; title: string; text: string; via: string; error?: string }> {
  if (!isPublicUrl(url))
    return { ok: false, url, title: "", text: "", via: "blocked", error: "endereço não permitido" };
  // 1) leitura direta
  try {
    const r = await timed(url, { redirect: "follow" });
    const ct = r.headers.get("content-type") || "";
    if (r.ok && isPublicUrl(r.url || url)) {
      const raw = (await r.text()).slice(0, 2_000_000);
      if (/json|text\/plain|markdown/.test(ct))
        return { ok: true, url, title: url, text: raw.slice(0, maxChars), via: "direto" };
      const { title, text } = htmlToText(raw, maxChars);
      if (text.length > 500) return { ok: true, url, title, text, via: "direto" };
    }
  } catch {
    /* tenta o leitor */
  }
  // 2) leitor gratuito para sites montados com JavaScript
  try {
    const headers: Record<string, string> = { Accept: "text/plain", "X-Return-Format": "markdown" };
    if (process.env.JINA_API_KEY && !isMemberCall()) headers.Authorization = `Bearer ${process.env.JINA_API_KEY}`;
    const r = await timed(`https://r.jina.ai/${url}`, { headers }, 25_000);
    if (r.ok) {
      const md = await r.text();
      const title = /^Title:\s*(.*)$/m.exec(md)?.[1] ?? url;
      const body = md.split(/Markdown Content:\s*/)[1] ?? md;
      if (body.trim().length > 200)
        return { ok: true, url, title, text: body.slice(0, maxChars), via: "leitor" };
    }
  } catch {
    /* sem leitor */
  }
  return { ok: false, url, title: "", text: "", via: "falhou", error: "não consegui ler a página" };
}

/** Pesquisa + leitura das melhores páginas em paralelo. */
export async function researchWeb(query: string, opts: { pages?: number; urls?: string[] } = {}) {
  const want = opts.pages ?? 3;
  const search = opts.urls?.length
    ? { results: [] as SearchResult[], engine: "links", tried: [] as string[] }
    : await webSearch(query, 8);
  const targets = opts.urls?.length
    ? opts.urls
    : search.results.slice(0, want + 2).map((r) => r.url);
  const reads = await Promise.all(targets.slice(0, want + 2).map((u) => readPage(u, 9000)));
  const pages = reads
    .filter((r) => r.ok)
    .slice(0, want)
    .map((r) => ({
      title: r.title || search.results.find((s) => s.url === r.url)?.title || r.url,
      url: r.url,
      text: r.text,
    }));
  // sem leitura: usa pelo menos os resumos da busca
  if (!pages.length && search.results.length) {
    return {
      engine: search.engine,
      pages: search.results
        .slice(0, 5)
        .map((r) => ({ title: r.title, url: r.url, text: r.snippet })),
      onlySnippets: true,
    };
  }
  return { engine: search.engine, pages, onlySnippets: false };
}
