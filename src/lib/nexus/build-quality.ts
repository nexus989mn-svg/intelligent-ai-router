// Construção e correção: Claude/Codex do Puter quando ativo; depois só modelos com tier gratuito explícito.
export type Target = { provider_slug: string; model_id: string };
export const STRONG_FALLBACK: Target[] = [
  // V63.9: Nemotron 3 Ultra (550B) — o mais forte. Rota grátis é o OpenRouter (a NVIDIA direta dá 404 nesse id).
  // Só roda quando a chave OPENROUTER_API_KEY estiver correta (hoje está 401/antiga); depois disso é o primeiro.
  { provider_slug: "openrouter", model_id: "nvidia/nemotron-3-ultra-550b-a55b:free" },
  // reserva do Nemotron pela chave NVIDIA do dono (id que responde 200): super-vl-120b.
  { provider_slug: "nvidia", model_id: "nvidia/nemotron-3.5-super-vl-120b-a12b" },
  // V49: só modelos que estão respondendo hoje (os antigos saíram do ar e derrubavam o provedor inteiro na fila)
  // V57: o 2.5 Flash vive sobrecarregado (503); antes dele entram os Gemini novos que a chave enxerga (bestGeminiTargets)
  { provider_slug: "gemini", model_id: "gemini-2.5-flash" },
  { provider_slug: "cerebras", model_id: "gpt-oss-120b" },
  { provider_slug: "mistral", model_id: "codestral-latest" },
  { provider_slug: "groq", model_id: "qwen/qwen3.8-27b" },
];

/** Versão "3.8" de um id do Gemini (para escolher o mais novo). */
export function geminiVersion(id: string) {
  const m = /gemini-(\d+(?:\.\d+)?)/.exec(id);
  return m ? Number(m[1]) : id === "gemini-pro-latest" ? 99 : 0;
}
/**
 * V57: os Gemini que a chave do Gemini enxerga HOJE (catálogo sincronizado), do mais forte ao mais rápido:
 * Pro mais novo, depois Flash mais novo. Só modelos de texto (sem imagem, voz, live, lite).
 */
export function pickGemini(ids: string[]) {
  const text = ids.filter((id) => /^gemini-/.test(id) && !/image|tts|live|lite|transcribe|translate|embedding|customtools|computer|robotics|audio/.test(id));
  const pro = text.filter((id) => /-pro(-preview)?$|^gemini-pro-latest$/.test(id)).sort((a, b) => geminiVersion(b) - geminiVersion(a) || (a.includes("preview") ? 1 : -1));
  const flash = text.filter((id) => /-flash(-preview)?$/.test(id) && geminiVersion(id) >= 3).sort((a, b) => geminiVersion(b) - geminiVersion(a));
  // gemini-pro-latest é só um apelido: fica depois do pro com versão explícita
  const pros = [...pro.filter((x) => x !== "gemini-pro-latest").slice(0, 1), ...pro.filter((x) => x === "gemini-pro-latest")];
  return { pro: pros.slice(0, 2), flash: flash.slice(0, 2) };
}
export async function bestGeminiTargets(db: any) {
  const { data } = await db.from("nexus_model_catalog").select("model_id").eq("provider_slug", "gemini").eq("status", "disponivel").limit(200);
  return pickGemini(((data ?? []) as any[]).map((r) => String(r.model_id)));
}
// V38: "\\." dentro da regex procurava uma barra invertida, então o Gemini 2.5 Flash era marcado como fraco por engano.
// Claude/Codex/GPT-5 (Puter) também contam como fortes.
const STRONG = /claude|codex|gpt-5|qwen.*coder|deepseek|qwen3|nemotron-3|gemini-2\.5-(flash|pro)|gemini-[34]|gemini-pro-latest|gpt-oss-120b|codestral/i;
// V64: nome "forte" não basta — variantes pequenas (nano/mini/small/tiny/lite, 8b, até 15B) são FRACAS mesmo
// que a família seja forte (ex.: nemotron-3-nano-30b passava como forte por conter "nemotron-3").
const WEAK_HINT = /(^|[-_/ .])(nano|mini|small|tiny|lite)([-_/ .:]|$)|flash-8b|\b(?:[1-9]|1[0-5])b\b/i;
export function isWeakModel(model: string) { return WEAK_HINT.test(model) || !STRONG.test(model); }

// =====================================================================================================
// V57.1 — nada de IA fixa: a Nexus escolhe sozinha, no catálogo de HOJE, os modelos grátis mais fortes.
// Saiu um modelo maior? Ele entra na frente automaticamente. Saiu do ar (404)? Sai da fila sozinho.
// =====================================================================================================
const SKIP = /-vision-|aya-vision|image|tts|whisper|transcribe|translate|embed|guard|safeguard|live|audio|vision-only|rerank|moderation|ocr|voxtral|tiny/i;
/** Força estimada pelo nome (tamanho, família, versão). null = não serve para escrever código/texto. */
export function modelStrength(provider: string, id: string): number | null {
  const s = id.toLowerCase();
  if (SKIP.test(s)) return null;
  let v = 40;
  const size = /(\d+(?:\.\d+)?)b\b/.exec(s.replace(/-a\d+(\.\d+)?b\b/, ""));
  if (size) {
    const b = Number(size[1]);
    v = b >= 400 ? 88 : b >= 200 ? 84 : b >= 100 ? 80 : b >= 60 ? 70 : b >= 30 ? 62 : b >= 20 ? 56 : 42;
  }
  if (/claude|gpt-5|o\d-|opus|sonnet/.test(s)) v = Math.max(v, 98);
  if (/^gemini-|\/gemini-/.test(s)) {
    const ver = geminiVersion(s.replace(/^.*\//, ""));
    if (/-pro|pro-latest/.test(s)) v = 88 + Math.min(ver, 9);
    else if (/flash/.test(s)) v = 66 + Math.min(ver, 9) * 4;
  }
  if (/deepseek|kimi|glm-[45]|qwen3.*(coder|max)|mistral-large|large-latest/.test(s)) v = Math.max(v, 80);
  // DeepSeek V4 Pro: nível de fronteira em código; Flash: rápido e bom
  if (/deepseek-v\d.*pro/.test(s)) v = Math.max(v, 93);
  else if (/deepseek-v\d.*flash/.test(s)) v = Math.max(v, 84);
  if (/codestral|coder/.test(s)) v += 4;
  if (/ultra|max\b/.test(s)) v += 3;
  // ("gemini" contém "mini": só conta como palavra separada)
  if (/(^|[-_/ .])(lite|mini|small|nano|tiny)([-_/ .:]|$)|flash-8b|\b(1|3|7|8)b\b/.test(s)) v -= 25;
  return v;
}
export type CatalogRow = { provider_slug: string; model_id: string; free?: boolean | null; caps?: any };
/** Ordena os grátis por força; tira os que saíram do ar e empurra os que estão sem cota agora. */
export function rankFreeModels(
  rows: CatalogRow[],
  opts: { enabled: Set<string>; dead?: Set<string>; busy?: Set<string>; proven?: Set<string>; badProviders?: Set<string>; max?: number; perProvider?: number },
) {
  const seen = new Set<string>();
  const out: (Target & { score: number })[] = [];
  for (const r of rows) {
    const key = `${r.provider_slug}|${r.model_id}`;
    if (seen.has(key) || !opts.enabled.has(r.provider_slug) || r.free === false || opts.dead?.has(key) || opts.badProviders?.has(r.provider_slug)) continue;
    if (r.caps && typeof r.caps === "object" && !("chat" in r.caps) && !("code" in r.caps)) continue;
    const score = modelStrength(r.provider_slug, r.model_id);
    if (score === null) continue;
    seen.add(key);
    // já respondeu de verdade: confiança; nunca testado: entra, mas atrás dos comprovados de força parecida
    const trust = opts.proven ? (opts.proven.has(key) ? 8 : -10) : 0;
    out.push({ provider_slug: r.provider_slug, model_id: r.model_id, score: score + trust - (opts.busy?.has(key) ? 50 : 0) });
  }
  // variedade: no máximo N por provedor (um provedor fora do ar não pode ocupar a fila toda)
  const per = new Map<string, number>();
  return out
    .sort((a, b) => b.score - a.score)
    .filter((t) => {
      const n = per.get(t.provider_slug) ?? 0;
      per.set(t.provider_slug, n + 1);
      return n < (opts.perProvider ?? 2);
    })
    .slice(0, opts.max ?? 8)
    .map(({ provider_slug, model_id }) => ({ provider_slug, model_id }));
}
/** Rodadas com no máximo um modelo por provedor (o gateway tenta um modelo de cada provedor por chamada). */
export function targetRounds(list: Target[]) {
  const rounds: Target[][] = [];
  for (const t of list) {
    const r = rounds.find((x) => !x.some((y) => y.provider_slug === t.provider_slug));
    if (r) r.push(t);
    else rounds.push([t]);
  }
  return rounds;
}
export async function autoTargets(db: any, max = 8): Promise<Target[]> {
  const since = new Date(Date.now() - 7 * 24 * 3600_000).toISOString();
  const [{ data: cat }, { data: prov }, { data: logs }] = await Promise.all([
    db.from("nexus_model_catalog").select("provider_slug, model_id, free, caps").eq("status", "disponivel").limit(2000),
    db.from("providers").select("slug, enabled, status"),
    db.from("request_logs").select("provider_slug, model, http_status, ts, success").gte("ts", since).order("ts", { ascending: false }).limit(5000),
  ]);
  // ligado e com crédito (provedor "sem crédito" não ocupa vaga na fila)
  const enabled = new Set(((prov ?? []) as any[]).filter((p) => p.enabled && p.slug !== "puter" && p.status !== "no_credit").map((p) => String(p.slug)));
  const dead = new Set<string>();
  const busy = new Set<string>();
  const ok = new Set<string>();
  const streak = new Map<string, number>();
  const provOk = new Map<string, number>();
  const provFail = new Map<string, number>();
  for (const l of (logs ?? []) as any[]) {
    const key = `${l.provider_slug}|${l.model}`;
    (l.success ? provOk : provFail).set(l.provider_slug, ((l.success ? provOk : provFail).get(l.provider_slug) ?? 0) + 1);
    if (l.success) {
      ok.add(key);
      continue;
    }
    if (ok.has(key)) continue; // respondeu depois da falha: está vivo
    // V57.5: 3 falhas seguidas (recusa 403, pedido grande demais 400, resposta quebrada, tempo esgotado) = fora da fila
    // (só falhas das últimas 24 h: no dia seguinte ele ganha outra chance)
    if (Date.now() - new Date(l.ts).getTime() < 24 * 3600_000) streak.set(key, (streak.get(key) ?? 0) + 1);
    if ((streak.get(key) ?? 0) >= 3) dead.add(key);
    if ([404, 410].includes(Number(l.http_status))) dead.add(key);
    else if ([429, 503, 529].includes(Number(l.http_status)) && Date.now() - new Date(l.ts).getTime() < 30 * 60_000) busy.add(key);
  }
  // provedor que só falhou na semana (ex.: lista Claude "grátis" mas nunca respondeu) fica de fora
  const badProviders = new Set([...provFail.keys()].filter((p) => (provFail.get(p) ?? 0) >= 3 && !(provOk.get(p) ?? 0)));
  return rankFreeModels((cat ?? []) as CatalogRow[], { enabled, dead, busy, proven: ok, badProviders, max });
}
