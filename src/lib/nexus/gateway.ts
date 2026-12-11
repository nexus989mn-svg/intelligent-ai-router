// Gateway core: circular queue rotation across providers.
// Server-only.
import { callProvider, type ChatRequest, type ProviderRow } from "./adapters";
import type { Database } from "@/integrations/supabase/types";

import { hasToolContext, type ToolCall, type Usage } from "./tool-calling";

type ProviderStatus = Database["public"]["Enums"]["provider_status"];

type DbProvider = {
  id: string;
  slug: string;
  name: string;
  secret_name: string;
  base_url: string;
  default_model: string | null;
  enabled: boolean;
  status: ProviderStatus;
  queue_position: number;
  request_count: number;
  success_count: number;
  error_count: number;
  avg_response_ms: number;
};

const VIRTUAL_AUTO_MODELS = new Set(["nexus-auto", "auto"]);

function isAutoModel(model?: string | null) {
  return !model || VIRTUAL_AUTO_MODELS.has(model);
}

function canServeRequestedModel(provider: DbProvider, model?: string | null) {
  return isAutoModel(model) || provider.default_model === model;
}

function providerRequest(req: ChatRequest, provider: DbProvider): ChatRequest {
  if (isAutoModel(req.model)) {
    return { ...req, model: undefined };
  }
  if (provider.default_model === req.model) {
    return req;
  }
  return { ...req, model: provider.default_model ?? req.model };
}

export type GatewayResult = {
  ok: true;
  provider_slug: string;
  provider_name: string;
  model: string;
  text: string;
  latency_ms: number;
  attempts: number;
  est_tokens: number;
  toolCalls?: ToolCall[];
  finishReason?: string;
  usage?: Usage;
} | {
  ok: false;
  error: string;
  attempts: number;
  tried: string[];
};

export async function runGateway(
  admin: any, // SupabaseClient with service role
  req: ChatRequest,
): Promise<GatewayResult> {
  const { data: providers, error } = await admin
    .from("providers")
    .select("*")
    .eq("enabled", true)
    .neq("status", "no_credit")
    .order("queue_position", { ascending: true });

  if (error) return { ok: false, error: error.message, attempts: 0, tried: [] };
  if (!providers || providers.length === 0) return { ok: false, error: "No active providers configured", attempts: 0, tried: [] };

  const requestedModel = req.model;
  const modelMatched = (providers as DbProvider[]).filter((p) => canServeRequestedModel(p, requestedModel) || hasToolContext(req));
  if (modelMatched.length === 0) {
    return {
      ok: false,
      error: `Model not available in Nexus: ${requestedModel}`,
      attempts: 0,
      tried: [],
    };
  }

  // Aditivo: re-rank usando histórico do Learning Engine (não altera DB, não bloqueia).
  let ordered = modelMatched;
  try {
    const { data: hist } = await admin
      .from("nexus_learning")
      .select("tool, success, duration_ms, quality")
      .eq("mission_type", "gateway")
      .order("created_at", { ascending: false })
      .limit(200);
    if (hist && hist.length) {
      const { rankTools } = await import("./engines/decision-engine");
      const candidates = ordered.map((p) => ({
        slug: p.slug, name: p.name, category: "llm", enabled: true,
      }));
      const records = hist.map((h: any) => ({
        tool: h.tool, success: h.success,
        durationMs: h.duration_ms ?? undefined,
        quality: h.quality != null ? Number(h.quality) : undefined,
      }));
      const ranked = rankTools({ taskKind: "gateway", candidates, history: records });
      const slugToScore = new Map(ranked.map((r) => [r.tool, r.score]));
      ordered = [...ordered].sort(
        (a, b) => (slugToScore.get(b.slug) ?? 0) - (slugToScore.get(a.slug) ?? 0),
      );
    }
  } catch { /* aditivo: nunca quebra o gateway */ }

  if (hasToolContext(req) && !isAutoModel(requestedModel)) {
    ordered = [...ordered.filter(p => p.default_model === requestedModel), ...ordered.filter(p => p.default_model !== requestedModel)];
  }

  let attempts = 0;
  const tried: string[] = [];

  for (const p of ordered) {
    if (p.status === "no_credit") continue; // skip but keep in rotation
    attempts++;
    tried.push(p.slug);
    const t0 = Date.now();
    const row: ProviderRow = {
      slug: p.slug, base_url: p.base_url, default_model: p.default_model, secret_name: p.secret_name,
    };
    const upstreamReq = providerRequest(req, p);
    const res = await callProvider(row, upstreamReq);
    const latency = Date.now() - t0;

    if (res.ok) {
      const newAvg = p.request_count > 0
        ? Math.round((p.avg_response_ms * p.request_count + latency) / (p.request_count + 1))
        : latency;
      await admin.from("providers").update({
        last_used_at: new Date().toISOString(),
        request_count: p.request_count + 1,
        success_count: p.success_count + 1,
        avg_response_ms: newAvg,
        status: "active",
      }).eq("id", p.id);
      await admin.from("request_logs").insert({
        provider_id: p.id, provider_slug: p.slug, model: res.model,
        latency_ms: latency, status: "ok", http_status: 200, success: true,
        est_tokens: res.estTokens,
      });
      try {
        await admin.from("nexus_learning").insert({
          tool: p.slug, mission_type: "gateway", success: true,
          duration_ms: latency, quality: 1,
        });
      } catch { /* aditivo */ }
      return {
        ok: true, provider_slug: p.slug, provider_name: p.name, model: res.model,
        text: res.text, latency_ms: latency, attempts, est_tokens: res.estTokens,
        toolCalls: res.toolCalls, finishReason: res.finishReason, usage: res.usage,
      };
    }

    // Capability mismatch must not disable a provider that still serves text.
    if (hasToolContext(req) && (res.errorCode === "tools_unsupported" || res.errorCode === "bad_request")) {
      await admin.from("request_logs").insert({ provider_id: p.id, provider_slug: p.slug, model: upstreamReq.model ?? p.default_model, queue: "gateway", caller: "api", latency_ms: latency, status: "tools_unsupported", http_status: res.status, error: "Tool contract rejected", success: false });
      continue;
    }

    // Failure → demote & rotate
    let nextStatus: ProviderStatus = "error";
    let switchReason = res.errorCode;
    if (res.errorCode === "no_credit") nextStatus = "no_credit";
    else if (res.errorCode === "auth") nextStatus = "error";
    else if (res.errorCode === "rate_limit") nextStatus = "active"; // transient
    else if (res.errorCode === "timeout") nextStatus = "active";
    else if (res.errorCode === "unavailable") nextStatus = "active";

    await admin.from("providers").update({
      last_error_at: new Date().toISOString(),
      last_error: `${res.errorCode}: ${res.message}`.slice(0, 500),
      error_count: p.error_count + 1,
      request_count: p.request_count + 1,
      status: nextStatus,
    }).eq("id", p.id);

    // Move to end of queue
    const { data: maxRow } = await admin.from("providers").select("queue_position").order("queue_position", { ascending: false }).limit(1).single();
    const maxPos = maxRow?.queue_position ?? p.queue_position;
    await admin.from("providers").update({ queue_position: maxPos + 1 }).eq("id", p.id);

    await admin.from("request_logs").insert({
      provider_id: p.id, provider_slug: p.slug, model: upstreamReq.model ?? p.default_model,
      latency_ms: latency, status: "error", http_status: res.status,
      error: res.message, switch_reason: switchReason, success: false,
    });
    try {
      await admin.from("nexus_learning").insert({
        tool: p.slug, mission_type: "gateway", success: false,
        duration_ms: latency, quality: 0, notes: res.errorCode,
      });
    } catch { /* aditivo */ }
  }

  return { ok: false, error: "All providers failed", attempts, tried };
}
