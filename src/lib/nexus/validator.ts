// Real provider validation: discover models, score them, pick the best free
// model, run a real test request. Server-only.
import { callProvider, getProviderSecret, type ProviderRow } from "./adapters";
import { GPU_PROVIDERS } from "./media/catalog";

export type DiscoveredModel = {
  id: string;
  free: boolean;
  score: number;
  reason: string;
};

export type ValidationResult = {
  provider_slug: string;
  api_valid: boolean;
  models_total: number;
  models_free: number;
  models_paid: number;
  picked_model: string | null;
  pick_reason: string;
  test_ok: boolean;
  test_latency_ms: number | null;
  test_response: string | null;
  test_error: string | null;
  final_status: "active" | "no_credit" | "error";
  is_limited: boolean; // true => only free models / saldo zero mas funcional
  message: string;
};

const TIMEOUT = 20_000;
async function withTimeout<T>(p: Promise<T>, ms = TIMEOUT): Promise<T> {
  return await Promise.race([
    p,
    new Promise<T>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms)),
  ]);
}

// --- Free detection per provider ---
// Some providers are entirely free tier (Groq, Cerebras, Gemini free tier,
// SambaNova, Cohere trial, GitHub Models, Cloudflare workers AI free quota).
const FREE_PROVIDERS = new Set([
  "groq",
  "cerebras",
  "gemini",
  "sambanova",
  "cohere",
  "github",
  "cloudflare",
  "mistral",
  // V57.4: DeepSeek funciona com o crédito do cadastro (5M tokens/30 dias). Sem saldo, ele só recusa (não cobra).
  "deepseek",
]);

function isFreeModel(slug: string, modelId: string, pricing?: any): boolean {
  if (FREE_PROVIDERS.has(slug)) return true;
  const id = modelId.toLowerCase();
  if (id.includes(":free") || id.endsWith("-free") || id.includes("/free")) return true;
  if (pricing) {
    const p = pricing.prompt ?? pricing.input ?? pricing.input_cost_per_token;
    const c = pricing.completion ?? pricing.output ?? pricing.output_cost_per_token;
    const np = parseFloat(String(p ?? "0"));
    const nc = parseFloat(String(c ?? "0"));
    if (!isNaN(np) && !isNaN(nc) && np === 0 && nc === 0) return true;
  }
  return false;
}

// Exclude non-chat models
function isChatModel(id: string): boolean {
  const s = id.toLowerCase();
  const bad = [
    "embed",
    "embedding",
    "whisper",
    "tts",
    "audio",
    "speech",
    "image",
    "vision-only",
    "stable-diffusion",
    "sdxl",
    "flux",
    "dall",
    "rerank",
    "guard",
    "moderation",
    "moderat",
    "safety",
    "bge-",
    "/bge",
    "/m2-",
    "code-search",
    "ada-002",
  ];
  return !bad.some((b) => s.includes(b));
}

// Higher score = better. Simple heuristics.
function scoreModel(id: string): { score: number; reason: string } {
  const s = id.toLowerCase();
  let score = 0;
  const reasons: string[] = [];

  // Family bonuses (newer / stronger models)
  if (s.includes("llama-3.3") || s.includes("llama3.3") || s.includes("llama-3-3")) {
    score += 50;
    reasons.push("Llama 3.3");
  } else if (s.includes("llama-3.1") || s.includes("llama3.1") || s.includes("llama-3-1")) {
    score += 40;
    reasons.push("Llama 3.1");
  } else if (s.includes("llama-3") || s.includes("llama3")) {
    score += 30;
    reasons.push("Llama 3");
  }
  if (s.includes("gemini-2.5") || s.includes("gemini-2-5")) {
    score += 55;
    reasons.push("Gemini 2.5");
  } else if (s.includes("gemini-2.0") || s.includes("gemini-2-0")) {
    score += 45;
    reasons.push("Gemini 2.0");
  } else if (s.includes("gemini-1.5") || s.includes("gemini-1-5")) {
    score += 35;
    reasons.push("Gemini 1.5");
  }
  if (s.includes("mistral-large") || s.includes("mixtral-8x22")) {
    score += 45;
    reasons.push("Mistral Large");
  } else if (s.includes("mixtral")) {
    score += 35;
    reasons.push("Mixtral");
  } else if (s.includes("mistral-small")) {
    score += 30;
    reasons.push("Mistral Small");
  }
  if (s.includes("command-r-plus")) {
    score += 45;
    reasons.push("Command R+");
  } else if (s.includes("command-r")) {
    score += 35;
    reasons.push("Command R");
  }
  if (s.includes("qwen2.5") || s.includes("qwen-2.5")) {
    score += 40;
    reasons.push("Qwen 2.5");
  } else if (s.includes("qwen")) {
    score += 25;
    reasons.push("Qwen");
  }
  if (s.includes("deepseek-v3") || s.includes("deepseek-r1")) {
    score += 50;
    reasons.push("DeepSeek V3/R1");
  } else if (s.includes("deepseek")) {
    score += 30;
    reasons.push("DeepSeek");
  }
  if (s.includes("gpt-4o")) {
    score += 50;
    reasons.push("GPT-4o");
  }
  if (s.includes("flash")) {
    score += 8;
    reasons.push("flash");
  }

  // Param size sweet spot
  const sizeMatch = s.match(/(\d+)x?(\d*)b/);
  if (sizeMatch) {
    const n = parseInt(sizeMatch[1], 10);
    if (n >= 70) {
      score += 30;
      reasons.push(`${n}B`);
    } else if (n >= 30) {
      score += 25;
      reasons.push(`${n}B`);
    } else if (n >= 13) {
      score += 18;
      reasons.push(`${n}B`);
    } else if (n >= 7) {
      score += 12;
      reasons.push(`${n}B`);
    } else if (n >= 3) {
      score += 6;
      reasons.push(`${n}B`);
    }
  }

  // Instruct/chat preferred
  if (s.includes("instruct") || s.includes("chat") || s.includes("-it")) {
    score += 8;
    reasons.push("instruct");
  }

  // Penalize previews/experimental slightly (favor stable)
  if (s.includes("preview") || s.includes("experiment")) {
    score -= 4;
  }
  if (s.includes("nano") || s.includes("tiny")) {
    score -= 6;
  }
  if (s.includes("guard") || s.includes("safety")) {
    score -= 100;
  }

  return { score, reason: reasons.join(" + ") || "fallback" };
}

// --- Discovery ---
async function fetchJson(
  url: string,
  init?: RequestInit,
): Promise<{ status: number; body: any; text: string }> {
  const res = await withTimeout(fetch(url, init));
  const text = await res.text();
  try {
    return { status: res.status, body: JSON.parse(text), text };
  } catch {
    return { status: res.status, body: null, text };
  }
}

async function discoverModels(
  p: ProviderRow,
): Promise<{ ok: boolean; status: number; models: DiscoveredModel[]; error?: string }> {
  const key = getProviderSecret(p.secret_name);
  if (key === undefined || (!key && p.secret_name !== "KEYLESS")) return { ok: false, status: 0, models: [], error: `Missing secret ${p.secret_name}` };

  try {
    if (p.slug === "gemini") {
      const r = await fetchJson(`${p.base_url}/models?key=${key}`);
      if (r.status !== 200)
        return { ok: false, status: r.status, models: [], error: r.text.slice(0, 300) };
      const list = (r.body?.models ?? []) as any[];
      const out: DiscoveredModel[] = [];
      for (const m of list) {
        const id = String(m.name || "").replace(/^models\//, "");
        if (!id) continue;
        const methods: string[] = m.supportedGenerationMethods || [];
        if (!methods.includes("generateContent")) continue;
        if (!isChatModel(id)) continue;
        const sc = scoreModel(id);
        out.push({ id, free: true, score: sc.score, reason: sc.reason });
      }
      return { ok: true, status: 200, models: out };
    }

    if (p.slug === "cloudflare") {
      const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
      if (!accountId)
        return { ok: false, status: 0, models: [], error: "CLOUDFLARE_ACCOUNT_ID not set" };
      const r = await fetchJson(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/models/search?per_page=200&task=Text Generation`,
        { headers: key ? { Authorization: `Bearer ${key}` } : {} },
      );
      if (r.status !== 200)
        return { ok: false, status: r.status, models: [], error: r.text.slice(0, 300) };
      const list = (r.body?.result ?? []) as any[];
      const out: DiscoveredModel[] = [];
      for (const m of list) {
        const id = String(m.name || "");
        if (!id || !isChatModel(id)) continue;
        const sc = scoreModel(id);
        out.push({ id, free: true, score: sc.score, reason: sc.reason });
      }
      return { ok: true, status: 200, models: out };
    }

    // GitHub Models (Azure endpoint) doesn't expose /models reliably -> trust default + curated
    if (p.slug === "github") {
      const candidates = [
        "gpt-4o-mini",
        "gpt-4o",
        "Llama-3.3-70B-Instruct",
        "Llama-3.1-70B-Instruct",
        "Mistral-large",
        "Mistral-Nemo",
        "Phi-3.5-mini-instruct",
        "Cohere-command-r-plus",
      ];
      const out = candidates.map((id) => {
        const sc = scoreModel(id);
        return { id, free: true, score: sc.score, reason: sc.reason };
      });
      return { ok: true, status: 200, models: out };
    }

    // OpenAI-compatible /models
    const r = await fetchJson(`${p.base_url}/models`, {
      headers: key ? { Authorization: `Bearer ${key}` } : {},
    });
    if (r.status === 401 || r.status === 403)
      return { ok: false, status: r.status, models: [], error: "auth failed" };
    if (r.status !== 200)
      return { ok: false, status: r.status, models: [], error: r.text.slice(0, 300) };
    const list: any[] = r.body?.data ?? r.body?.models ?? r.body ?? [];
    const out: DiscoveredModel[] = [];
    for (const m of list) {
      const id = String(m.id || m.name || "");
      if (!id || !isChatModel(id)) continue;
      const free = isFreeModel(p.slug, id, m.pricing);
      const sc = scoreModel(id);
      out.push({ id, free, score: sc.score, reason: sc.reason });
    }
    return { ok: true, status: 200, models: out };
  } catch (e: any) {
    return { ok: false, status: 0, models: [], error: String(e?.message || e) };
  }
}

export async function validateProvider(
  admin: any,
  p: ProviderRow & { id: string; name: string },
): Promise<ValidationResult> {
  // Deep audit for Novita (Sandbox voucher) and GitHub Models (permissions)
  if (p.slug === "novita" || p.slug === "github") {
    const { auditNovita, auditGithub } = await import("./audit");
    return p.slug === "novita" ? auditNovita(admin, p) : auditGithub(admin, p);
  }

  // Kaggle é ON-DEMAND: o notebook liga só quando é chamado (auto-start). Quando ninguém
  // está usando, o túnel fica fora do ar DE PROPÓSITO — validar aqui só gerava erro 1016/530
  // e DESLIGAVA o provedor à toa. Então não validamos: mantemos ligado e seguimos.
  if (GPU_PROVIDERS.has(p.slug)) {
    await admin
      .from("providers")
      .update({ status: "active", enabled: true, last_error: null })
      .eq("id", p.id);
    return {
      provider_slug: p.slug,
      api_valid: true,
      models_total: 0,
      models_free: 0,
      models_paid: 0,
      picked_model: p.default_model ?? null,
      pick_reason: "on-demand",
      test_ok: true,
      test_latency_ms: null,
      test_response: null,
      test_error: null,
      final_status: "active",
      is_limited: false,
      message: "on-demand (GPU grátis liga quando chamada)",
    };
  }

  const result: ValidationResult = {
    provider_slug: p.slug,
    api_valid: false,
    models_total: 0,
    models_free: 0,
    models_paid: 0,
    picked_model: null,
    pick_reason: "",
    test_ok: false,
    test_latency_ms: null,
    test_response: null,
    test_error: null,
    final_status: "error",
    is_limited: false,
    message: "",
  };

  // Mark testing
  await admin.from("providers").update({ status: "testing" }).eq("id", p.id);

  // 1) Discover
  // V57.2: o Puter é conectado pela CONTA (token guardado na Nexus), não por segredo do Lovable. Sem carregar o token
  // antes, a validação dizia "Missing secret PUTER_ACCOUNT" e DESLIGAVA o Puter sozinha.
  if (p.slug === "puter") await (await import("./puter-team.server")).ensurePuterToken(admin).catch(() => null);
  const disc = await discoverModels(p);
  result.api_valid = disc.ok;
  if (!disc.ok) {
    result.final_status = disc.status === 401 || disc.status === 403 ? "error" : "error";
    result.message = disc.error || "discovery failed";
    await admin
      .from("providers")
      .update({
        status: "error",
        // conta conectada (Puter) não é desligada por falha de leitura: fica com o erro na tela e tenta de novo depois
        ...(p.slug === "puter" ? {} : { enabled: false }),
        last_error: `discovery: ${result.message}`.slice(0, 500),
        last_error_at: new Date().toISOString(),
        notes: `0 modelos`,
      })
      .eq("id", p.id);
    await admin.from("request_logs").insert({
      provider_id: p.id,
      provider_slug: p.slug,
      model: null,
      status: "validation",
      http_status: disc.status,
      success: false,
      error: `Discovery falhou: ${result.message}`,
      switch_reason: "discovery_failed",
    });
    return result;
  }

  const models = disc.models;
  result.models_total = models.length;
  result.models_free = models.filter((m) => m.free).length;
  result.models_paid = result.models_total - result.models_free;

  // 2) Pick best free, fallback to paid
  const freeSorted = models.filter((m) => m.free).sort((a, b) => b.score - a.score);
  const paidSorted = models.filter((m) => !m.free).sort((a, b) => b.score - a.score);
  const candidates = [...freeSorted, ...paidSorted];

  if (candidates.length === 0) {
    result.message = "Nenhum modelo de chat encontrado";
    result.final_status = "error";
    await admin
      .from("providers")
      .update({
        status: "error",
        enabled: false,
        last_error: result.message,
        last_error_at: new Date().toISOString(),
        notes: `${models.length} modelos (nenhum chat)`,
      })
      .eq("id", p.id);
    return result;
  }

  // 3) Real test — try up to 4 candidates in score order
  const tryList = candidates.slice(0, 4);
  let workedModel: DiscoveredModel | null = null;
  let lastErr = "";
  let lastStatus = 0;
  let totalLatency = 0;
  let responseText = "";

  for (const cand of tryList) {
    const t0 = Date.now();
    const res = await callProvider(
      { slug: p.slug, base_url: p.base_url, default_model: cand.id, secret_name: p.secret_name },
      {
        messages: [
          { role: "system", content: "Você é um endpoint de teste." },
          { role: "user", content: "Teste Nexus IA. Responda apenas: OK" },
        ],
        max_tokens: 16,
        temperature: 0,
        model: cand.id,
      },
    );
    const latency = Date.now() - t0;
    totalLatency = latency;

    if (res.ok) {
      workedModel = cand;
      responseText = res.text;
      await admin.from("request_logs").insert({
        provider_id: p.id,
        provider_slug: p.slug,
        model: cand.id,
        latency_ms: latency,
        status: "validation",
        http_status: 200,
        success: true,
        switch_reason: `Selecionado: ${cand.reason} (score ${cand.score}, ${cand.free ? "gratuito" : "pago"})`,
      });
      break;
    }

    lastErr = res.message;
    lastStatus = res.status;
    await admin.from("request_logs").insert({
      provider_id: p.id,
      provider_slug: p.slug,
      model: cand.id,
      latency_ms: latency,
      status: "validation",
      http_status: res.status,
      success: false,
      error: `${res.errorCode}: ${res.message}`.slice(0, 500),
      switch_reason: `Fallback: ${cand.id} falhou (${res.errorCode})`,
    });

    if (res.errorCode === "auth") break; // no point trying others
    if (res.errorCode === "no_credit" && !cand.free) continue;
  }

  // 4) Status
  if (workedModel) {
    const allFree = result.models_paid === 0 || workedModel.free;
    result.test_ok = true;
    result.test_latency_ms = totalLatency;
    result.test_response = responseText.slice(0, 200);
    result.picked_model = workedModel.id;
    result.pick_reason = workedModel.reason;
    result.is_limited =
      allFree && FREE_PROVIDERS.has(p.slug) === false ? true : allFree && p.slug === "openrouter";
    result.final_status = "active";
    result.message = `OK • modelo: ${workedModel.id}`;

    await admin
      .from("providers")
      .update({
        status: "active",
        enabled: true,
        default_model: workedModel.id,
        last_used_at: new Date().toISOString(),
        last_error: null,
        last_error_at: null,
        notes: `${result.models_total} modelos • ${result.models_free} gratuitos • ativo: ${workedModel.id}${result.is_limited ? " (limitado)" : ""}`,
      })
      .eq("id", p.id);
  } else {
    const isNoCredit =
      lastStatus === 402 || /insufficient|quota|credit|billing|payment required/i.test(lastErr);
    const isRateLimit =
      lastStatus === 429 ||
      /rate.?limit|temporarily rate|too many requests|retry.?after/i.test(lastErr);

    if (isRateLimit) {
      const fallback = candidates[0];
      result.final_status = "active";
      result.is_limited = true;
      result.picked_model = fallback?.id ?? p.default_model;
      result.pick_reason = "rate-limited na validação (mantido na fila)";
      result.test_error = lastErr;
      result.message = `Rate limit transitório — mantido ativo`;
      await admin
        .from("providers")
        .update({
          status: "active",
          enabled: true,
          default_model: fallback?.id ?? p.default_model,
          last_error: `rate_limit (transitório): ${lastErr}`.slice(0, 500),
          last_error_at: new Date().toISOString(),
          notes: `${result.models_total} modelos • ${result.models_free} gratuitos • rate-limit transitório`,
        })
        .eq("id", p.id);
      return result;
    }

    result.final_status = isNoCredit ? "no_credit" : "error";
    result.test_error = lastErr;
    result.message = isNoCredit
      ? `Sem crédito e sem modelo liberado funcional`
      : `Falha no teste: ${lastErr.slice(0, 120)}`;

    await admin
      .from("providers")
      .update({
        status: result.final_status,
        enabled: result.final_status === "no_credit",
        last_error: `test: ${lastErr}`.slice(0, 500),
        last_error_at: new Date().toISOString(),
        notes: `${result.models_total} modelos • ${result.models_free} gratuitos • teste falhou`,
      })
      .eq("id", p.id);
  }

  return result;
}
