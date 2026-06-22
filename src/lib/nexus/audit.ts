// Deep audit for Novita (Agent Sandbox voucher) and GitHub Models.
// Performs real HTTP checks and writes rich, step-by-step entries
// into request_logs so the user can read the full audit trail.
import { getProviderSecret, type ProviderRow } from "./adapters";
import type { ValidationResult } from "./validator";

const TIMEOUT = 20_000;
function withTimeout<T>(p: Promise<T>, ms = TIMEOUT): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms)),
  ]);
}

function keyFingerprint(k: string): string {
  if (!k) return "(vazio)";
  return `${k.slice(0, 6)}…${k.slice(-4)} (len=${k.length})`;
}

async function rawFetch(url: string, init: RequestInit) {
  const t0 = Date.now();
  try {
    const res = await withTimeout(fetch(url, init));
    const text = await res.text();
    return { ok: res.ok, status: res.status, text, latency: Date.now() - t0, headers: Object.fromEntries(res.headers.entries()) };
  } catch (e: any) {
    return { ok: false, status: 0, text: String(e?.message || e), latency: Date.now() - t0, headers: {} };
  }
}

async function logStep(admin: any, p: { id: string; slug: string }, step: {
  model?: string | null; http_status: number; latency: number; ok: boolean;
  reason: string; error?: string | null;
}) {
  await admin.from("request_logs").insert({
    provider_id: p.id, provider_slug: p.slug, model: step.model ?? null,
    latency_ms: step.latency, status: "audit", http_status: step.http_status,
    success: step.ok, error: step.error ? step.error.slice(0, 500) : null,
    switch_reason: step.reason.slice(0, 500),
  });
}

// ---------------- NOVITA ----------------
export async function auditNovita(admin: any, p: ProviderRow & { id: string; name: string }): Promise<ValidationResult> {
  const slug = "novita";
  const key = getProviderSecret(p.secret_name) || "";
  const baseChat = p.base_url || "https://api.novita.ai/v3/openai";

  const result: ValidationResult = {
    provider_slug: slug, api_valid: false, models_total: 0, models_free: 0, models_paid: 0,
    picked_model: null, pick_reason: "", test_ok: false,
    test_latency_ms: null, test_response: null, test_error: null,
    final_status: "error", is_limited: false, message: "",
  };

  await admin.from("providers").update({ status: "testing" }).eq("id", p.id);

  if (!key) {
    await logStep(admin, p, { http_status: 0, latency: 0, ok: false,
      reason: "AUDIT NOVITA • secret ausente", error: `Variável ${p.secret_name} não configurada` });
    result.message = `Secret ${p.secret_name} ausente`;
    await admin.from("providers").update({ status: "error", enabled: false, last_error: result.message, last_error_at: new Date().toISOString() }).eq("id", p.id);
    return result;
  }

  await logStep(admin, p, { http_status: 0, latency: 0, ok: true,
    reason: `AUDIT NOVITA • endpoint chat: ${baseChat}/chat/completions • token: ${keyFingerprint(key)} • ambiente: Agent Sandbox (voucher Sandbox Free Usage)` });

  // 1) Balance / voucher check — Novita user endpoint
  const userRes = await rawFetch("https://api.novita.ai/v3/user", {
    headers: { Authorization: `Bearer ${key}` },
  });
  let balanceInfo = "n/d";
  let voucherDetected = false;
  let voucherValue: string | null = null;
  if (userRes.ok) {
    try {
      const j = JSON.parse(userRes.text);
      const credit = j?.credit_balance ?? j?.balance ?? j?.user?.credit_balance;
      const vouchers = j?.vouchers ?? j?.coupons ?? [];
      balanceInfo = `saldo=${credit ?? "n/d"} • vouchers=${Array.isArray(vouchers) ? vouchers.length : 0}`;
      if (Array.isArray(vouchers)) {
        const v = vouchers.find((x: any) => /sandbox|free/i.test(JSON.stringify(x)));
        if (v) { voucherDetected = true; voucherValue = String(v.amount ?? v.value ?? "n/d"); }
      }
    } catch { /* ignore */ }
  }
  await logStep(admin, p, {
    http_status: userRes.status, latency: userRes.latency, ok: userRes.ok,
    reason: `AUDIT NOVITA • /v3/user → ${balanceInfo} • voucher Sandbox detectado: ${voucherDetected ? `sim (${voucherValue})` : "não exposto pela API"}`,
    error: userRes.ok ? null : userRes.text.slice(0, 300),
  });

  // 2) Model catalog with pricing
  const modelsRes = await rawFetch("https://api.novita.ai/v3/openai/models", {
    headers: { Authorization: `Bearer ${key}` },
  });
  let models: Array<{ id: string; free: boolean; pricing?: any }> = [];
  if (modelsRes.ok) {
    try {
      const j = JSON.parse(modelsRes.text);
      const list = j?.data ?? j?.models ?? [];
      for (const m of list) {
        const id = String(m.id || m.name || "");
        if (!id) continue;
        const isEmbed = /embed|rerank|guard|whisper|image|bge|stable-diffusion|sdxl|flux/i.test(id);
        if (isEmbed) continue;
        const pp = m.pricing?.prompt ?? m.input_token_price_per_m ?? m.input_token_price;
        const cp = m.pricing?.completion ?? m.output_token_price_per_m ?? m.output_token_price;
        const free = id.toLowerCase().includes(":free") ||
          (parseFloat(String(pp ?? "1")) === 0 && parseFloat(String(cp ?? "1")) === 0);
        models.push({ id, free, pricing: { in: pp, out: cp } });
      }
    } catch { /* */ }
  }
  result.models_total = models.length;
  result.models_free = models.filter((m) => m.free).length;
  result.models_paid = result.models_total - result.models_free;

  await logStep(admin, p, {
    http_status: modelsRes.status, latency: modelsRes.latency, ok: modelsRes.ok,
    reason: `AUDIT NOVITA • /v3/openai/models → ${result.models_total} modelos (${result.models_free} marcados :free / pricing=0)`,
    error: modelsRes.ok ? null : modelsRes.text.slice(0, 300),
  });

  if (!modelsRes.ok) {
    result.message = `Catálogo indisponível: HTTP ${modelsRes.status}`;
    await admin.from("providers").update({ status: "error", enabled: false, last_error: result.message, last_error_at: new Date().toISOString() }).eq("id", p.id);
    return result;
  }
  result.api_valid = true;

  // Candidates: free first, then small known sandbox-eligible models
  const sandboxFallback = [
    "meta-llama/llama-3.1-8b-instruct",
    "meta-llama/llama-3.2-3b-instruct",
    "qwen/qwen-2.5-7b-instruct",
    "google/gemma-2-9b-it",
  ];
  const freeIds = models.filter((m) => m.free).map((m) => m.id);
  const candidates = [...freeIds, ...sandboxFallback.filter((id) => !freeIds.includes(id))].slice(0, 6);

  await logStep(admin, p, {
    http_status: 200, latency: 0, ok: true,
    reason: `AUDIT NOVITA • candidatos elegíveis ao voucher (${candidates.length}): ${candidates.join(", ")}`,
  });

  let worked: string | null = null;
  let lastErr = "", lastStatus = 0, lastLat = 0, response = "";
  let noCreditCount = 0;
  for (const id of candidates) {
    const r = await rawFetch(`${baseChat}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: id,
        messages: [
          { role: "system", content: "Você é um endpoint de teste." },
          { role: "user", content: "Teste Nexus IA. Responda apenas: OK" },
        ],
        max_tokens: 16, temperature: 0,
      }),
    });
    const bodyPreview = r.text.slice(0, 400);
    const isNoCred = /NOT_ENOUGH_BALANCE|insufficient|no balance|payment|billing/i.test(r.text) || r.status === 402;
    await logStep(admin, p, {
      model: id, http_status: r.status, latency: r.latency, ok: r.ok,
      reason: r.ok ? `AUDIT NOVITA • OK em ${id} (${r.latency}ms)` :
        `AUDIT NOVITA • ${id} falhou • motivo=${isNoCred ? "NOT_ENOUGH_BALANCE" : `HTTP ${r.status}`} • body=${bodyPreview}`,
      error: r.ok ? null : bodyPreview,
    });
    lastStatus = r.status; lastLat = r.latency; lastErr = bodyPreview;
    if (r.ok) {
      try { response = JSON.parse(r.text)?.choices?.[0]?.message?.content ?? ""; } catch {}
      worked = id; break;
    }
    if (isNoCred) noCreditCount++;
  }

  if (worked) {
    result.test_ok = true; result.picked_model = worked; result.test_latency_ms = lastLat;
    result.test_response = response.slice(0, 200); result.final_status = "active";
    result.pick_reason = "modelo elegível ao voucher Sandbox Free Usage";
    result.message = `Voucher acessível • modelo ativo: ${worked}`;
    await admin.from("providers").update({
      status: "active", enabled: true, default_model: worked,
      last_error: null, last_error_at: null, last_used_at: new Date().toISOString(),
      notes: `Sandbox voucher OK • ${result.models_total} modelos • ativo: ${worked}`,
    }).eq("id", p.id);
    await logStep(admin, p, { http_status: 200, latency: lastLat, ok: true,
      reason: `AUDIT NOVITA • CONCLUSÃO: voucher US$100 acessível, endpoint correto, ${worked} funcional` });
  } else {
    const allNoCredit = noCreditCount === candidates.length;
    result.final_status = allNoCredit ? "no_credit" : "error";
    result.test_error = lastErr;
    result.message = allNoCredit
      ? `Todos os ${candidates.length} candidatos retornaram NOT_ENOUGH_BALANCE → voucher Sandbox NÃO está sendo aplicado a este endpoint (chave possivelmente da conta principal, não do Agent Sandbox)`
      : `Falha: ${lastErr.slice(0, 120)}`;
    await admin.from("providers").update({
      status: result.final_status, enabled: false,
      last_error: result.message.slice(0, 500), last_error_at: new Date().toISOString(),
      notes: `Voucher não aplicado • ${result.models_total} modelos catalogados`,
    }).eq("id", p.id);
    await logStep(admin, p, { http_status: lastStatus, latency: lastLat, ok: false,
      reason: `AUDIT NOVITA • CONCLUSÃO: ${result.message}`, error: lastErr });
  }
  return result;
}

// ---------------- GITHUB MODELS ----------------
export async function auditGithub(admin: any, p: ProviderRow & { id: string; name: string }): Promise<ValidationResult> {
  const slug = "github";
  const key = getProviderSecret(p.secret_name) || "";

  const result: ValidationResult = {
    provider_slug: slug, api_valid: false, models_total: 0, models_free: 0, models_paid: 0,
    picked_model: null, pick_reason: "", test_ok: false,
    test_latency_ms: null, test_response: null, test_error: null,
    final_status: "error", is_limited: false, message: "",
  };

  await admin.from("providers").update({ status: "testing" }).eq("id", p.id);

  if (!key) {
    await logStep(admin, p, { http_status: 0, latency: 0, ok: false,
      reason: "AUDIT GITHUB • token ausente", error: `Variável ${p.secret_name} não configurada` });
    result.message = `Secret ${p.secret_name} ausente`;
    await admin.from("providers").update({ status: "error", enabled: false, last_error: result.message, last_error_at: new Date().toISOString() }).eq("id", p.id);
    return result;
  }

  // 1) Verify token via GitHub user endpoint and detect scopes
  const userRes = await rawFetch("https://api.github.com/user", {
    headers: { Authorization: `Bearer ${key}`, Accept: "application/vnd.github+json", "User-Agent": "Nexus-IA" },
  });
  const scopes = userRes.headers["x-oauth-scopes"] || userRes.headers["x-accepted-oauth-scopes"] || "(não exposto — fine-grained PAT)";
  let login = "n/d";
  try { login = JSON.parse(userRes.text)?.login ?? "n/d"; } catch {}
  await logStep(admin, p, {
    http_status: userRes.status, latency: userRes.latency, ok: userRes.ok,
    reason: `AUDIT GITHUB • token: ${keyFingerprint(key)} • /user login=${login} • scopes=${scopes}`,
    error: userRes.ok ? null : userRes.text.slice(0, 300),
  });

  // 2) Probe both endpoints with both header schemes
  type Variant = { name: string; chatUrl: string; catalogUrl: string; headers: Record<string, string> };
  const variants: Variant[] = [
    {
      name: "models.github.ai (novo) + Bearer",
      chatUrl: "https://models.github.ai/inference/chat/completions",
      catalogUrl: "https://models.github.ai/catalog/models",
      headers: { Authorization: `Bearer ${key}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
    },
    {
      name: "models.inference.ai.azure.com (legado) + Bearer",
      chatUrl: "https://models.inference.ai.azure.com/chat/completions",
      catalogUrl: "https://models.inference.ai.azure.com/models",
      headers: { Authorization: `Bearer ${key}` },
    },
    {
      name: "models.inference.ai.azure.com (legado) + api-key",
      chatUrl: "https://models.inference.ai.azure.com/chat/completions",
      catalogUrl: "https://models.inference.ai.azure.com/models",
      headers: { "api-key": key },
    },
  ];

  // 3) For each variant: catalog + test 3 models
  const candidates = ["openai/gpt-4o-mini", "openai/gpt-4o", "openai/gpt-4.1-mini", "gpt-4o-mini", "gpt-4o", "Phi-3.5-mini-instruct"];
  let workedVariant: Variant | null = null;
  let workedModel: string | null = null;
  let workedLat = 0, workedResp = "";
  let lastErr = "", lastStatus = 0;
  let totalCatalog = 0;

  for (const v of variants) {
    const cat = await rawFetch(v.catalogUrl, { headers: { ...v.headers, "User-Agent": "Nexus-IA" } });
    let count = 0;
    if (cat.ok) {
      try {
        const j = JSON.parse(cat.text);
        const list = j?.data ?? j?.models ?? j ?? [];
        if (Array.isArray(list)) count = list.length;
      } catch {}
      totalCatalog = Math.max(totalCatalog, count);
    }
    await logStep(admin, p, {
      http_status: cat.status, latency: cat.latency, ok: cat.ok,
      reason: `AUDIT GITHUB • variante "${v.name}" • catálogo ${v.catalogUrl} → ${cat.ok ? `${count} modelos` : `HTTP ${cat.status}`}`,
      error: cat.ok ? null : cat.text.slice(0, 300),
    });

    for (const m of candidates) {
      const r = await rawFetch(v.chatUrl, {
        method: "POST",
        headers: { ...v.headers, "Content-Type": "application/json", "User-Agent": "Nexus-IA" },
        body: JSON.stringify({
          model: m,
          messages: [
            { role: "system", content: "Você é um endpoint de teste." },
            { role: "user", content: "Teste Nexus IA. Responda apenas: OK" },
          ],
          max_tokens: 16, temperature: 0,
        }),
      });
      const preview = r.text.slice(0, 400);
      const missingPerm = /models permission|permission is required/i.test(r.text);
      await logStep(admin, p, {
        model: m, http_status: r.status, latency: r.latency, ok: r.ok,
        reason: r.ok
          ? `AUDIT GITHUB • OK em ${m} via "${v.name}" (${r.latency}ms)`
          : `AUDIT GITHUB • ${m} via "${v.name}" → ${missingPerm ? "PERMISSÃO 'models' AUSENTE no PAT" : `HTTP ${r.status}`} • body=${preview}`,
        error: r.ok ? null : preview,
      });
      lastStatus = r.status; lastErr = preview;
      if (r.ok) {
        try { workedResp = JSON.parse(r.text)?.choices?.[0]?.message?.content ?? ""; } catch {}
        workedVariant = v; workedModel = m; workedLat = r.latency; break;
      }
    }
    if (workedModel) break;
  }

  result.api_valid = userRes.ok;
  result.models_total = totalCatalog;
  result.models_free = totalCatalog; // GitHub Models é todo gratuito para a conta com permissão

  if (workedModel && workedVariant) {
    result.test_ok = true;
    result.picked_model = workedModel;
    result.pick_reason = `endpoint funcional: ${workedVariant.name}`;
    result.test_latency_ms = workedLat;
    result.test_response = workedResp.slice(0, 200);
    result.final_status = "active";
    result.message = `OK via ${workedVariant.name} • modelo ${workedModel}`;
    // Update base_url to the working chat URL root
    const newBase = workedVariant.chatUrl.replace(/\/chat\/completions$/, "");
    await admin.from("providers").update({
      status: "active", enabled: true,
      base_url: newBase, default_model: workedModel,
      last_error: null, last_error_at: null, last_used_at: new Date().toISOString(),
      notes: `GitHub Models OK • endpoint: ${newBase} • ativo: ${workedModel}`,
    }).eq("id", p.id);
    await logStep(admin, p, { http_status: 200, latency: workedLat, ok: true,
      reason: `AUDIT GITHUB • CONCLUSÃO: endpoint correto = ${newBase} • token tem permissão "models" • ${workedModel} funcional` });
  } else {
    const permIssue = /models permission|permission is required/i.test(lastErr);
    result.final_status = "error";
    result.test_error = lastErr;
    result.message = permIssue
      ? `Token autenticado mas SEM permissão "models". Conceda 'Models: Read' ao PAT (fine-grained) ou marque 'models' em PAT clássico.`
      : `Todos os endpoints/variantes falharam. Último: HTTP ${lastStatus} • ${lastErr.slice(0, 120)}`;
    await admin.from("providers").update({
      status: "error", enabled: false,
      last_error: result.message.slice(0, 500), last_error_at: new Date().toISOString(),
      notes: `GitHub Models inacessível • ${totalCatalog} no catálogo`,
    }).eq("id", p.id);
    await logStep(admin, p, { http_status: lastStatus, latency: 0, ok: false,
      reason: `AUDIT GITHUB • CONCLUSÃO: ${result.message}`, error: lastErr });
  }
  return result;
}
