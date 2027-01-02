// Descoberta de modelos e testes reais de capacidade. Só roda no servidor.
import { callProvider, getProviderSecret, type ProviderRow } from "../adapters";
import {
  estimateCaps,
  isFreeModel,
  mergeCaps,
  parseModelList,
  type CatalogModel,
  type CapSource,
} from "./capabilities";
import { OMNIROUTE_SLUG, omniConfig, resolveOmniRow } from "./omniroute";
import type { Capability } from "./specialties";
import { GPU_PLATFORMS_FULL } from "../media/catalog";

const TIMEOUT_MS = 20_000;

async function fetchJson(url: string, init?: RequestInit, ms = TIMEOUT_MS) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { ...init, signal: ctrl.signal });
    const text = await r.text();
    let body: any = null;
    try {
      body = JSON.parse(text);
    } catch {
      /* não é JSON */
    }
    return { status: r.status, body, text };
  } finally {
    clearTimeout(timer);
  }
}

export type DiscoverResult =
  | { ok: true; models: CatalogModel[] }
  | {
      ok: false;
      error: string;
      reason: "sem_chave" | "auth" | "sem_credito" | "pendente" | "erro";
    };

/** Lista os modelos de um provedor cadastrado. */
export async function discoverModels(p0: ProviderRow): Promise<DiscoverResult> {
  // GPU grátis é on-demand (liga só quando chamado): não proba ao vivo (dá 1016/530 desligado).
  // kaggle-hd e as plataformas extras (colab/lightning/saturn/paperspace) são usadas via a fila
  // de MÍDIA (imagem/voz/vídeo), não pelo gateway de texto → catálogo de texto vazio.
  if (p0.slug === "kaggle-hd" || (GPU_PLATFORMS_FULL as readonly string[]).includes(p0.slug))
    return { ok: true, models: [] };
  // O notebook 1 (kaggle) serve 4 LLMs de texto. Registramos FIXO pra aparecerem no gateway
  // mesmo com o notebook desligado (a chamada em si liga via auto-start).
  if (p0.slug === "kaggle") {
    const chat: Partial<Record<Capability, CapSource>> = { chat: "metadados" };
    const mk = (model_id: string, name: string, context: number): CatalogModel => ({
      provider_slug: "kaggle",
      model_id,
      name,
      context,
      caps: chat,
      free: true,
      pricing: null,
    });
    return {
      ok: true,
      models: [
        mk("qwen", "Qwen2.5-14B Instruct (geral PT+código)", 32768),
        mk("big", "Qwen2.5-32B Instruct (mais forte)", 32768),
        mk("coder", "Qwen2.5-Coder-32B (código/sites)", 32768),
        mk("r1", "DeepSeek-R1-Distill-14B (raciocínio)", 32768),
      ],
    };
  }
  if (p0.slug === OMNIROUTE_SLUG) {
    const cfg = omniConfig();
    if (cfg.localhost)
      return {
        ok: false,
        reason: "pendente",
        error:
          "NEXUS_AI_BASE_URL aponta para localhost: a Nexus (na Cloudflare) não alcança. Use o endereço público.",
      };
    if (!cfg.configured)
      return {
        ok: false,
        reason: "pendente",
        error: `Falta configurar: ${cfg.missing.join(", ")}`,
      };
  }
  const p = resolveOmniRow(p0);
  const key = getProviderSecret(p.secret_name);
  if (key === undefined || (!key && p.secret_name !== "KEYLESS"))
    return { ok: false, reason: "sem_chave", error: `Secret ${p.secret_name} não cadastrado` };
  try {
    let r: Awaited<ReturnType<typeof fetchJson>>;
    if (p.slug === "gemini") {
      r = await fetchJson(`${p.base_url.replace(/\/+$/, "")}/models?pageSize=200&key=${key}`);
    } else if (p.slug === "cloudflare") {
      const account = process.env.CLOUDFLARE_ACCOUNT_ID;
      if (!account)
        return { ok: false, reason: "pendente", error: "CLOUDFLARE_ACCOUNT_ID não cadastrado" };
      r = await fetchJson(
        `https://api.cloudflare.com/client/v4/accounts/${account}/ai/models/search?per_page=200`,
        { headers: key ? { Authorization: `Bearer ${key}` } : {} },
      );
      if (r.status === 200) return { ok: true, models: parseCloudflare(r.body) };
    } else if (p.slug === "github") {
      // GitHub Models não lista modelos de forma confiável: lista curta conhecida, marcada como estimada.
      const ids = ["gpt-4o-mini", "gpt-4o", "Llama-3.3-70B-Instruct", "Mistral-large", "Phi-4"];
      return { ok: true, models: parseModelList(p.slug, { data: ids.map((id) => ({ id })) }) };
    } else {
      r = await fetchJson(`${p.base_url.replace(/\/+$/, "")}/models`, {
        headers: key ? { Authorization: `Bearer ${key}` } : {},
      });
    }
    if (r.status === 401 || r.status === 403)
      return { ok: false, reason: "auth", error: `Chave recusada (HTTP ${r.status})` };
    if (r.status === 402 || /insufficient|credit|balance|billing/i.test(r.text.slice(0, 400)))
      return { ok: false, reason: "sem_credito", error: `Sem crédito: ${r.text.slice(0, 160)}` };
    if (r.status !== 200)
      return { ok: false, reason: "erro", error: `HTTP ${r.status}: ${r.text.slice(0, 200)}` };
    const models = parseModelList(p.slug, r.body);
    if (!models.length)
      return { ok: false, reason: "erro", error: "O provedor não devolveu nenhum modelo" };
    return { ok: true, models };
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    return {
      ok: false,
      reason: "erro",
      error: /abort/i.test(msg)
        ? "Sem resposta em 20 s (desligado ou dormindo?)"
        : msg.slice(0, 200),
    };
  }
}

function parseCloudflare(body: any): CatalogModel[] {
  const out: CatalogModel[] = [];
  for (const m of body?.result ?? []) {
    const id = String(m?.name ?? "");
    if (!id) continue;
    const task = String(m?.task?.name ?? "").toLowerCase();
    const caps: Partial<Record<Capability, CapSource>> = {};
    if (task.includes("text generation"))
      Object.assign(caps, estimateCaps(id), { chat: "metadados" });
    else if (task.includes("text-to-image")) caps.image_gen = "metadados";
    else if (task.includes("speech recognition")) caps.stt = "metadados";
    else if (task.includes("text-to-speech")) caps.tts = "metadados";
    else if (task.includes("embedding")) caps.embeddings = "metadados";
    else if (task.includes("image-to-text")) caps.vision = "metadados";
    else continue;
    out.push({
      provider_slug: "cloudflare",
      model_id: id,
      name: id.split("/").pop() ?? id,
      context: null,
      caps,
      free: true,
      pricing: null,
    });
  }
  return out;
}

/** Salva a descoberta mantendo o que já foi confirmado por teste. */
export async function saveDiscovery(admin: any, slug: string, models: CatalogModel[]) {
  const { data: prev } = await admin
    .from("nexus_model_catalog")
    .select("model_id, caps")
    .eq("provider_slug", slug);
  const prevMap = new Map<string, any>((prev ?? []).map((r: any) => [r.model_id, r.caps]));
  const now = new Date().toISOString();
  const rows = models.map((m) => ({
    provider_slug: slug,
    model_id: m.model_id,
    name: m.name,
    context: m.context,
    caps: mergeCaps(prevMap.get(m.model_id), m.caps),
    free: isFreeModel(slug, m.model_id, m.free),
    pricing: m.pricing,
    status: "disponivel",
    last_seen_at: now,
    updated_at: now,
  }));
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await admin
      .from("nexus_model_catalog")
      .upsert(rows.slice(i, i + 200), { onConflict: "provider_slug,model_id" });
    if (error) throw new Error(error.message);
  }
  // Modelos que sumiram da lista do provedor ficam marcados, não apagados.
  const ids = new Set(models.map((m) => m.model_id));
  const gone = [...prevMap.keys()].filter((id) => !ids.has(id));
  for (let i = 0; i < gone.length; i += 100)
    await admin
      .from("nexus_model_catalog")
      .update({ status: "sumiu", updated_at: now })
      .eq("provider_slug", slug)
      .in("model_id", gone.slice(i, i + 100));
  return { saved: rows.length, gone: gone.length };
}

export type CapTest = "chat" | "code" | "tools" | "vision";

// PNG 16×16 vermelho para o teste de visão.
const RED_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAF0lEQVR4nGP4z8BAEiJN9aiGUQ1DSgMAkPn/Afnh+ngAAAAASUVORK5CYII=";

/** Teste real: manda um pedido pequeno e confere a resposta. */
export async function testCapability(p: ProviderRow, model: string, test: CapTest) {
  const t0 = Date.now();
  const base = { model, temperature: 0, max_tokens: test === "code" ? 120 : 24 } as const;
  const req =
    test === "chat"
      ? { ...base, messages: [{ role: "user" as const, content: "Responda apenas: ok" }] }
      : test === "code"
        ? {
            ...base,
            messages: [
              {
                role: "user" as const,
                content:
                  "Escreva só o código de uma função JavaScript soma(a, b) que retorna a + b.",
              },
            ],
          }
        : test === "tools"
          ? {
              ...base,
              messages: [
                { role: "user" as const, content: "Que horas são em São Paulo? Use a ferramenta." },
              ],
              tools: [
                {
                  type: "function" as const,
                  function: {
                    name: "hora_atual",
                    description: "Hora atual de uma cidade",
                    parameters: {
                      type: "object",
                      properties: { cidade: { type: "string" } },
                      required: ["cidade"],
                    },
                  },
                },
              ],
              tool_choice: "auto" as const,
            }
          : {
              ...base,
              messages: [
                {
                  role: "user" as const,
                  content: [
                    { type: "text", text: "Qual é a cor desta imagem? Responda com uma palavra." },
                    { type: "image_url", image_url: { url: RED_PNG } },
                  ] as any,
                },
              ],
            };
  const r = await callProvider(p, req as any);
  const ms = Date.now() - t0;
  if (!r.ok)
    return {
      ok: false,
      ms,
      reason: r.errorCode ?? "erro",
      error: String(r.message ?? "falhou").slice(0, 200),
    };
  const text = String(r.text ?? "");
  const pass =
    test === "chat"
      ? text.trim().length > 0
      : test === "code"
        ? /function\s+soma|soma\s*=|=>/.test(text)
        : test === "tools"
          ? Boolean(r.toolCalls?.length)
          : /vermelh|red|rojo/i.test(text);
  return {
    ok: pass,
    ms,
    reason: pass ? "ok" : "resposta_errada",
    error: pass
      ? null
      : test === "tools"
        ? "O modelo respondeu em texto, sem chamar a ferramenta"
        : `Resposta: ${text.slice(0, 120)}`,
  };
}

/** Acorda o OmniRoute (container que dorme): só lista modelos, não gasta crédito. */
export async function wakeOmniRoute() {
  const cfg = omniConfig();
  if (!cfg.configured || !cfg.baseUrl) return { configured: false, awake: false, ms: 0 };
  const t0 = Date.now();
  try {
    const r = await fetchJson(
      `${cfg.baseUrl}/models`,
      { headers: { Authorization: `Bearer ${process.env.NEXUS_AI_API_KEY}` } },
      4_000,
    );
    return { configured: true, awake: r.status === 200, ms: Date.now() - t0, status: r.status };
  } catch {
    // Timeout é esperado quando ele está acordando: o pedido já serviu de despertador.
    return { configured: true, awake: false, ms: Date.now() - t0 };
  }
}
