// Gateway core: circular queue rotation across providers.
// Server-only.
import type { RouteTarget, SpecialtyId } from "./ai/specialties";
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
  last_error_at?: string | null;
};

const VIRTUAL_AUTO_MODELS = new Set(["nexus-auto", "auto"]);

// Provedor marcado "sem crédito" volta a ser tentado depois do intervalo
// (cotas gratuitas costumam renovar por hora/dia). Antes ele ficava fora para sempre.
const NO_CREDIT_RETRY_MS = Number(process.env.NEXUS_NO_CREDIT_RETRY_MIN || 60) * 60_000;

function isRetryable(p: { status: ProviderStatus; last_error_at?: string | null }) {
  if (p.status !== "no_credit") return true;
  const at = p.last_error_at ? new Date(p.last_error_at).getTime() : 0;
  return Date.now() - at > NO_CREDIT_RETRY_MS;
}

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

export type GatewayResult =
  | {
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
    }
  | {
      ok: false;
      error: string;
      attempts: number;
      tried: string[];
    };

export interface GatewayOptions {
  /** especialidade da tarefa: usa o provedor/modelo escolhido em IA → Especialidades */
  specialty?: SpecialtyId | null;
  /** modelos fixos (agente ou skill), tentados antes da especialidade */
  targets?: RouteTarget[];
  strictTargets?: boolean;
}

// Despertador do OmniRoute no servidor: quando chega um pedido e o OmniRoute está ligado,
// manda um sinal (sem esperar) no máximo a cada 4 minutos. Se ele dormia, acorda enquanto
// a fila atende pelos outros provedores.
let lastOmniWake = 0;
function autoWakeOmni(providers: any[] | null | undefined) {
  if (!providers?.some((p) => p?.slug === "omniroute" && p?.enabled)) return;
  if (Date.now() - lastOmniWake < 4 * 60_000) return;
  lastOmniWake = Date.now();
  import("./ai/discovery.server").then((m) => m.wakeOmniRoute()).catch(() => {});
}

export async function runGateway(
  admin: any, // SupabaseClient with service role
  req: ChatRequest,
  opts: GatewayOptions = {},
): Promise<GatewayResult> {
  const { data: allProviders, error } = await admin
    .from("providers")
    .select("*")
    .eq("enabled", true)
    .order("queue_position", { ascending: true });

  if (error) return { ok: false, error: error.message, attempts: 0, tried: [] };
  autoWakeOmni(allProviders);
  const allowedSlugs = new Set((opts.targets ?? []).map((t) => t.provider_slug));
  const providers = (allProviders ?? []).filter((p: DbProvider) => isRetryable(p) && (!opts.strictTargets || allowedSlugs.has(p.slug)));
  if (providers.length === 0)
    return { ok: false, error: "No active providers configured", attempts: 0, tried: [] };

  const requestedModel = req.model;
  const modelMatched = (providers as DbProvider[]).filter(
    (p) => canServeRequestedModel(p, requestedModel) || hasToolContext(req),
  );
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
        slug: p.slug,
        name: p.name,
        category: "llm",
        enabled: true,
      }));
      const records = hist.map((h: any) => ({
        tool: h.tool,
        success: h.success,
        durationMs: h.duration_ms ?? undefined,
        quality: h.quality != null ? Number(h.quality) : undefined,
      }));
      const ranked = rankTools({ taskKind: "gateway", candidates, history: records });
      const slugToScore = new Map(ranked.map((r) => [r.tool, r.score]));
      ordered = [...ordered].sort(
        (a, b) => (slugToScore.get(b.slug) ?? 0) - (slugToScore.get(a.slug) ?? 0),
      );
    }
  } catch {
    /* aditivo: nunca quebra o gateway */
  }

  if (hasToolContext(req) && !isAutoModel(requestedModel)) {
    ordered = [
      ...ordered.filter((p) => p.default_model === requestedModel),
      ...ordered.filter((p) => p.default_model !== requestedModel),
    ];
  }

  // Especialidades (IA → Especialidades): escolhidos primeiro, o resto da fila depois.
  let routeModels = new Map<string, string>();
  if ((opts.specialty || opts.targets?.length) && isAutoModel(requestedModel)) {
    try {
      const { specialtyTargets, orderBySpecialty } = await import("./ai/routes.server");
      const specialty = opts.strictTargets ? [] : await specialtyTargets(admin, opts.specialty);
      const r = orderBySpecialty(ordered, [...(opts.targets ?? []), ...specialty]);
      ordered = r.ordered;
      routeModels = r.models;
    } catch {
      /* aditivo */
    }
  }

  let attempts = 0;
  const tried: string[] = [];

  const omniDefault = process.env.NEXUS_AI_DEFAULT_MODEL?.trim();
  // Puter só entra quando foi chamado pelo nome (time do Puter, skills); nunca na fila comum
  ordered = ordered.filter((p) => p.slug !== "puter" || routeModels.has("puter"));
  if (ordered.some((p) => p.slug === "puter")) {
    const { ensurePuterToken } = await import("./puter-team.server");
    await ensurePuterToken(admin);
  }
  for (const p of ordered) {
    if (!isRetryable(p)) continue; // sem crédito recente: pula, mas continua na rotação
    // OmniRoute só entra com modelo gratuito definido (rota de especialidade ou padrão).
    if (p.slug === "omniroute" && !routeModels.get(p.slug) && !omniDefault && !p.default_model)
      continue;
    attempts++;
    tried.push(p.slug);
    const t0 = Date.now();
    const row: ProviderRow = {
      slug: p.slug,
      base_url: p.base_url,
      default_model: p.default_model,
      secret_name: p.secret_name,
    };
    const routed = routeModels.get(p.slug);
    const upstreamReq = routed ? { ...req, model: routed } : providerRequest(req, p);
    const res = await callProvider(row, upstreamReq);
    const latency = Date.now() - t0;

    if (res.ok) {
      const newAvg =
        p.request_count > 0
          ? Math.round((p.avg_response_ms * p.request_count + latency) / (p.request_count + 1))
          : latency;
      await admin
        .from("providers")
        .update({
          last_used_at: new Date().toISOString(),
          request_count: p.request_count + 1,
          success_count: p.success_count + 1,
          avg_response_ms: newAvg,
          status: "active",
        })
        .eq("id", p.id);
      await admin.from("request_logs").insert({
        provider_id: p.id,
        provider_slug: p.slug,
        model: res.model,
        latency_ms: latency,
        status: "ok",
        http_status: 200,
        success: true,
        est_tokens: res.estTokens,
      });
      try {
        await admin.from("nexus_learning").insert({
          tool: p.slug,
          mission_type: "gateway",
          success: true,
          duration_ms: latency,
          quality: 1,
        });
      } catch {
        /* aditivo */
      }
      return {
        ok: true,
        provider_slug: p.slug,
        provider_name: p.name,
        model: res.model,
        text: res.text,
        latency_ms: latency,
        attempts,
        est_tokens: res.estTokens,
        toolCalls: res.toolCalls,
        finishReason: res.finishReason,
        usage: res.usage,
      };
    }

    // Capability mismatch must not disable a provider that still serves text.
    if (
      hasToolContext(req) &&
      (res.errorCode === "tools_unsupported" || res.errorCode === "bad_request")
    ) {
      await admin.from("request_logs").insert({
        provider_id: p.id,
        provider_slug: p.slug,
        model: upstreamReq.model ?? p.default_model,
        queue: "gateway",
        caller: "api",
        latency_ms: latency,
        status: "tools_unsupported",
        http_status: res.status,
        error: "Tool contract rejected",
        success: false,
      });
      continue;
    }

    // Failure → demote & rotate
    let nextStatus: ProviderStatus = "error";
    const switchReason = res.errorCode;
    if (res.errorCode === "no_credit") nextStatus = "no_credit";
    else if (res.errorCode === "auth") nextStatus = "error";
    else if (res.errorCode === "rate_limit")
      nextStatus = "active"; // transient
    else if (res.errorCode === "timeout") nextStatus = "active";
    else if (res.errorCode === "unavailable") nextStatus = "active";

    await admin
      .from("providers")
      .update({
        last_error_at: new Date().toISOString(),
        last_error: `${res.errorCode}: ${res.message}`.slice(0, 500),
        error_count: p.error_count + 1,
        request_count: p.request_count + 1,
        status: nextStatus,
      })
      .eq("id", p.id);

    // Move to end of queue
    const { data: maxRow } = await admin
      .from("providers")
      .select("queue_position")
      .order("queue_position", { ascending: false })
      .limit(1)
      .single();
    const maxPos = maxRow?.queue_position ?? p.queue_position;
    await admin
      .from("providers")
      .update({ queue_position: maxPos + 1 })
      .eq("id", p.id);

    await admin.from("request_logs").insert({
      provider_id: p.id,
      provider_slug: p.slug,
      model: upstreamReq.model ?? p.default_model,
      latency_ms: latency,
      status: "error",
      http_status: res.status,
      error: res.message,
      switch_reason: switchReason,
      success: false,
    });
    try {
      await admin.from("nexus_learning").insert({
        tool: p.slug,
        mission_type: "gateway",
        success: false,
        duration_ms: latency,
        quality: 0,
        notes: res.errorCode,
      });
    } catch {
      /* aditivo */
    }
  }

  return { ok: false, error: "All providers failed", attempts, tried };
}

// =====================================================================
// Streaming real: a resposta chega ao cliente conforme o provedor gera.
// Failover acontece antes do primeiro byte; depois disso o stream segue
// com o provedor escolhido. Sem tools (tool calling usa o caminho acima).
// =====================================================================
export type GatewayStreamResult =
  | {
      ok: true;
      stream: ReadableStream<Uint8Array>;
      provider_slug: string;
      provider_name: string;
      model: string;
      attempts: number;
    }
  | { ok: false; error: string; attempts: number; tried: string[] };

async function recordFailure(
  admin: any,
  p: DbProvider,
  res: { errorCode: string; message: string; status: number },
  latency: number,
  model: string | null | undefined,
) {
  let nextStatus: ProviderStatus = "error";
  if (res.errorCode === "no_credit") nextStatus = "no_credit";
  else if (["rate_limit", "timeout", "unavailable"].includes(res.errorCode)) nextStatus = "active";
  await admin
    .from("providers")
    .update({
      last_error_at: new Date().toISOString(),
      last_error: `${res.errorCode}: ${res.message}`.slice(0, 500),
      error_count: p.error_count + 1,
      request_count: p.request_count + 1,
      status: nextStatus,
    })
    .eq("id", p.id);
  const { data: maxRow } = await admin
    .from("providers")
    .select("queue_position")
    .order("queue_position", { ascending: false })
    .limit(1)
    .single();
  await admin
    .from("providers")
    .update({ queue_position: (maxRow?.queue_position ?? p.queue_position) + 1 })
    .eq("id", p.id);
  await admin.from("request_logs").insert({
    provider_id: p.id,
    provider_slug: p.slug,
    model: model ?? p.default_model,
    latency_ms: latency,
    status: "error",
    http_status: res.status,
    error: res.message,
    switch_reason: res.errorCode,
    success: false,
  });
}

async function recordSuccess(
  admin: any,
  p: DbProvider,
  latency: number,
  model: string,
  estTokens: number,
) {
  const newAvg =
    p.request_count > 0
      ? Math.round((p.avg_response_ms * p.request_count + latency) / (p.request_count + 1))
      : latency;
  await admin
    .from("providers")
    .update({
      last_used_at: new Date().toISOString(),
      request_count: p.request_count + 1,
      success_count: p.success_count + 1,
      avg_response_ms: newAvg,
      status: "active",
    })
    .eq("id", p.id);
  await admin.from("request_logs").insert({
    provider_id: p.id,
    provider_slug: p.slug,
    model,
    latency_ms: latency,
    status: "ok",
    http_status: 200,
    success: true,
    est_tokens: estTokens,
  });
}

/** Converte um resultado completo em SSE no formato OpenAI (para provedores sem streaming). */
export function bufferedToSse(result: { text: string; model: string }) {
  const enc = new TextEncoder();
  const id = `nexus-${Date.now()}`;
  const created = Math.floor(Date.now() / 1000);
  const chunk = (delta: any, finish: string | null) =>
    `data: ${JSON.stringify({ id, object: "chat.completion.chunk", created, model: result.model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
  return new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(enc.encode(chunk({ role: "assistant" }, null)));
      // pequenos pedaços para o cliente renderizar progressivamente
      const parts = result.text.match(/[\s\S]{1,48}/g) ?? [];
      for (const part of parts) c.enqueue(enc.encode(chunk({ content: part }, null)));
      c.enqueue(enc.encode(chunk({}, "stop")));
      c.enqueue(enc.encode("data: [DONE]\n\n"));
      c.close();
    },
  });
}

export async function runGatewayStream(
  admin: any,
  req: ChatRequest,
  opts: GatewayOptions = {},
): Promise<GatewayStreamResult> {
  const { openProviderStream, supportsNativeStream } = await import("./adapters");
  const { data: all, error } = await admin
    .from("providers")
    .select("*")
    .eq("enabled", true)
    .order("queue_position", { ascending: true });
  if (error) return { ok: false, error: error.message, attempts: 0, tried: [] };
  autoWakeOmni(all);
  const providers = ((all ?? []) as DbProvider[]).filter(
    (p) => isRetryable(p) && canServeRequestedModel(p, req.model),
  );
  if (!providers.length) {
    return {
      ok: false,
      error: isAutoModel(req.model)
        ? "No active providers configured"
        : `Model not available in Nexus: ${req.model}`,
      attempts: 0,
      tried: [],
    };
  }

  let streamOrder = providers;
  let streamModels = new Map<string, string>();
  if ((opts.specialty || opts.targets?.length) && isAutoModel(req.model)) {
    try {
      const { specialtyTargets, orderBySpecialty } = await import("./ai/routes.server");
      const r = orderBySpecialty(providers, [
        ...(opts.targets ?? []),
        ...(await specialtyTargets(admin, opts.specialty)),
      ]);
      streamOrder = r.ordered;
      streamModels = r.models;
    } catch {
      /* aditivo */
    }
  }

  streamOrder = streamOrder.filter((p) => p.slug !== "puter" || streamModels.has("puter"));
  if (streamOrder.some((p) => p.slug === "puter")) {
    const { ensurePuterToken } = await import("./puter-team.server");
    await ensurePuterToken(admin);
  }
  let attempts = 0;
  const tried: string[] = [];
  for (const p of streamOrder) {
    if (
      p.slug === "omniroute" &&
      !streamModels.get(p.slug) &&
      !process.env.NEXUS_AI_DEFAULT_MODEL?.trim() &&
      !p.default_model
    )
      continue;
    attempts++;
    tried.push(p.slug);
    const t0 = Date.now();
    const row: ProviderRow = {
      slug: p.slug,
      base_url: p.base_url,
      default_model: p.default_model,
      secret_name: p.secret_name,
    };
    const streamRouted = streamModels.get(p.slug);
    const upstreamReq = streamRouted ? { ...req, model: streamRouted } : providerRequest(req, p);

    if (!supportsNativeStream(row, upstreamReq)) {
      const res = await callProvider(row, upstreamReq);
      const latency = Date.now() - t0;
      if (!res.ok) {
        await recordFailure(admin, p, res, latency, upstreamReq.model);
        continue;
      }
      await recordSuccess(admin, p, latency, res.model, res.estTokens);
      return {
        ok: true,
        stream: bufferedToSse({ text: res.text, model: res.model }),
        provider_slug: p.slug,
        provider_name: p.name,
        model: res.model,
        attempts,
      };
    }

    const opened = await openProviderStream(row, upstreamReq);
    if (!opened.ok) {
      await recordFailure(admin, p, opened, Date.now() - t0, upstreamReq.model);
      continue;
    }

    // Repassa os bytes do provedor e conta o tamanho para registrar no final.
    let chars = 0;
    const decoder = new TextDecoder();
    const inputChars = req.messages
      .map((m) => (typeof m.content === "string" ? m.content : ""))
      .join(" ").length;
    const tap = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        chars += decoder.decode(chunk, { stream: true }).length;
        controller.enqueue(chunk);
      },
      async flush() {
        try {
          await recordSuccess(
            admin,
            p,
            Date.now() - t0,
            opened.model,
            Math.ceil((inputChars + chars / 3) / 4),
          );
        } catch {
          /* log nunca quebra o stream */
        }
      },
    });
    return {
      ok: true,
      stream: opened.response.body!.pipeThrough(tap),
      provider_slug: p.slug,
      provider_name: p.name,
      model: opened.model,
      attempts,
    };
  }
  return { ok: false, error: "All providers failed", attempts, tried };
}
