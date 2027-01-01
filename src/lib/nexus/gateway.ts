// Gateway core: circular queue rotation across providers.
// Server-only.
import { currentGatewayAccess, runWithGatewayAccess } from "./access.server";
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

/** Falhou nos últimos 15 min e não respondeu desde então → vai para o fim (continua como reserva). */
export function demoteRecentFailures<T extends { last_error_at?: string | null; last_used_at?: string | null; last_error?: string | null }>(list: T[], now = Date.now()): T[] {
  const bad = (p: T) => {
    const at = p.last_error_at ? new Date(p.last_error_at).getTime() : 0;
    if (!at || now - at > 15 * 60_000) return false;
    const ok = p.last_used_at ? new Date(p.last_used_at).getTime() : 0;
    return at > ok && /^(timeout|rate_limit|no_credit|unavailable|server_error|unknown)/i.test(String(p.last_error ?? ""));
  };
  return [...list.filter((p) => !bad(p)), ...list.filter(bad)];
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
  /** V42: escopo de um membro (sem = lê o escopo do pedido; null explícito = fila do admin) */
  access?: import("./access.server").GatewayAccess | null;
  /** especialidade da tarefa: usa o provedor/modelo escolhido em IA → Especialidades */
  specialty?: SpecialtyId | null;
  /** modelos fixos (agente ou skill), tentados antes da especialidade */
  targets?: RouteTarget[];
  strictTargets?: boolean;
}



// ---------- V42: escopo do membro ----------
// Membro usa só as chaves dele e, se liberado, as IAs da casa. Chave dele que falha NUNCA mexe no
// status/fila do provedor do admin (só o provedor da casa é tratado como hoje).
type ScopedProvider = DbProvider & { __own?: boolean };
async function gatewayScope(opts: GatewayOptions) {
  if (opts.access !== undefined) return opts.access;
  const { currentGatewayAccess } = await import("./access.server");
  return currentGatewayAccess();
}
/** V44: os provedores que valem para um escopo (o /models do membro lista só os dele). */
export const providersForScope = (admin: any, scope: import("./access.server").GatewayAccess | null) => loadProviders(admin, scope);

async function loadProviders(admin: any, scope: import("./access.server").GatewayAccess | null) {
  let q = admin.from("providers").select("*").order("queue_position", { ascending: true });
  if (!scope) q = q.eq("enabled", true);
  const { data, error } = await q;
  if (error || !scope) return { data: data as ScopedProvider[] | null, error };
  const rows = ((data ?? []) as ScopedProvider[])
    // membro: as chaves DELE + os gratuitos sem chave (ligados na conta dele, não usam conta de ninguém)
    // + as contas da extensão liberadas (IAs da casa). Nenhuma chave sua é usada.
    .filter((p) => (scope.keys[p.slug] && p.secret_name !== "KEYLESS") || (p.enabled && p.secret_name === "KEYLESS") || (p.enabled && p.slug.startsWith("ext-") && scope.house.includes(p.slug)))
    // falha num gratuito sem chave chamado por membro também não mexe no status/fila do seu painel
    .map((p) => ({ ...p, __own: Boolean(scope.keys[p.slug]) || p.secret_name === "KEYLESS" }));
  return { data: applyMemberQueue(rows, scope), error: null };
}
/** V44: a fila do membro manda (ordem, desligados fora, modelo preferido). Sem fila montada: chaves dele
 * primeiro, depois a extensão, depois os gratuitos sem chave. */
export function applyMemberQueue(rows: ScopedProvider[], scope: import("./access.server").GatewayAccess): ScopedProvider[] {
  const order = scope.order ?? {};
  const base = (p: ScopedProvider) => (scope.keys[p.slug] && p.secret_name !== "KEYLESS" ? 10 : p.slug.startsWith("ext-") ? 30 : 60);
  return rows
    .filter((p) => order[p.slug]?.enabled !== false)
    .map((p, i) => ({ p: order[p.slug]?.model ? { ...p, default_model: order[p.slug]!.model! } : p, k: (order[p.slug]?.position ?? 1000 + base(p)) * 1000 + i }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.p);
}

/** V44: todo registro de chamada de membro leva o dono (o painel dele lê só os dele). */
function logOwner(): { user_id?: string } {
  const s = currentGatewayAccess();
  return s ? { user_id: s.userId } : {};
}

const NO_MEMBER_AI =
  "Sua conta ainda não tem IA ligada: cadastre uma chave em Minha conta (tem passo a passo) ou peça ao administrador para liberar as IAs da extensão.";

export async function runGateway(
  admin: any, // SupabaseClient with service role
  req: ChatRequest,
  opts: GatewayOptions = {},
): Promise<GatewayResult> {
  // escopo passado à mão (máquina do GitHub) vira o escopo do pedido inteiro (registros com dono)
  if (opts.access !== undefined && currentGatewayAccess() !== opts.access)
    return runWithGatewayAccess(opts.access, () => runGateway(admin, req, opts));
  const scope = await gatewayScope(opts);
  const { data: allProviders, error } = await loadProviders(admin, scope);

  if (error) return { ok: false, error: error.message, attempts: 0, tried: [] };
  const allowedSlugs = new Set((opts.targets ?? []).map((t) => t.provider_slug));
  // membro: alvos fixos que ele não tem viram só preferência (não esvazia a fila dele)
  const strict = opts.strictTargets && !(scope && !(allProviders ?? []).some((p) => allowedSlugs.has(p.slug)));
  const providers = ((allProviders ?? []) as ScopedProvider[]).filter((p) => (p.__own || isRetryable(p)) && (!strict || allowedSlugs.has(p.slug)));
  if (providers.length === 0)
    return { ok: false, error: scope ? NO_MEMBER_AI : "No active providers configured", attempts: 0, tried: [] };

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
  // membro: a ordem é a fila DELE (o histórico de aprendizado é do seu painel)
  if (!scope) try {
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

  // V49: quem falhou há pouco (tempo esgotado, limite, sem crédito) e ainda não voltou a responder vai para o fim
  // desta fila — antes, Mistral/Kilo travavam 30 s cada antes do Gemini responder.
  ordered = demoteRecentFailures(ordered as any[]) as typeof ordered;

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
      // especialidades do admin não valem para membro (a fila dele é só dele)
      const specialty = opts.strictTargets || scope ? [] : await specialtyTargets(admin, opts.specialty);
      const r = orderBySpecialty(ordered, [...(opts.targets ?? []), ...specialty]);
      ordered = r.ordered;
      routeModels = r.models;
    } catch {
      /* aditivo */
    }
  }

  // V83: mesmo com especialidade/targets, quem deu 429/timeout/sem-crédito há pouco vai para o FIM.
  // Sem isso o OpenRouter no limite do dia era reordenado pra frente e tentado PRIMEIRO em toda
  // chamada (429), segurando o chat/plano/build por minutos antes de cair no Gemini.
  ordered = demoteRecentFailures(ordered as any[]) as typeof ordered;

  let attempts = 0;
  const tried: string[] = [];

  const omniDefault = process.env.NEXUS_AI_DEFAULT_MODEL?.trim();
  // Puter só entra quando foi chamado pelo nome (time do Puter, skills); nunca na fila comum
  ordered = ordered.filter((p) => p.slug !== "puter" || routeModels.has("puter"));
  if (ordered.some((p) => p.slug === "puter")) {
    const { ensurePuterToken } = await import("./puter-team.server");
    await ensurePuterToken(admin);
  }
  for (const p of ordered as ScopedProvider[]) {
    if (!p.__own && !isRetryable(p)) continue; // sem crédito recente: pula, mas continua na rotação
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
      ...(p.__own && scope ? { api_key: scope.keys[p.slug] } : {}),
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
      if (!p.__own)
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
      if (scope && !p.__own) await (await import("./access.server")).countHouseUse(scope.userId);
      await admin.from("request_logs").insert({
        ...logOwner(),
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
        if (!currentGatewayAccess()) await admin.from("nexus_learning").insert({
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
        ...logOwner(),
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

    // chave do membro falhou: só pula para a próxima (o provedor do admin não é rebaixado)
    if (p.__own) {
      await admin.from("request_logs").insert({
        ...logOwner(),
        provider_id: p.id,
        provider_slug: p.slug,
        model: upstreamReq.model ?? p.default_model,
        latency_ms: latency,
        status: "error",
        http_status: res.status,
        error: `chave do membro: ${res.message}`.slice(0, 500),
        switch_reason: res.errorCode,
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
        ...logOwner(),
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
      if (!currentGatewayAccess()) await admin.from("nexus_learning").insert({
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
        ...logOwner(),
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
        ...logOwner(),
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
  if (opts.access !== undefined && currentGatewayAccess() !== opts.access)
    return runWithGatewayAccess(opts.access, () => runGatewayStream(admin, req, opts));
  const { openProviderStream, supportsNativeStream } = await import("./adapters");
  const scope = await gatewayScope(opts);
  const { data: all, error } = await loadProviders(admin, scope);
  if (error) return { ok: false, error: error.message, attempts: 0, tried: [] };
  const providers = ((all ?? []) as ScopedProvider[]).filter(
    (p) => (p.__own || isRetryable(p)) && canServeRequestedModel(p, req.model),
  );
  if (!providers.length) {
    return {
      ok: false,
      error: scope
        ? NO_MEMBER_AI
        : isAutoModel(req.model)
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
        ...(scope ? [] : await specialtyTargets(admin, opts.specialty)),
      ]);
      streamOrder = r.ordered;
      streamModels = r.models;
    } catch {
      /* aditivo */
    }
  }
  // V83: idem no streaming — rebaixa quem falhou há pouco (antes o stream nunca rebaixava ninguém).
  streamOrder = demoteRecentFailures(streamOrder as any[]) as typeof streamOrder;

  streamOrder = streamOrder.filter((p) => p.slug !== "puter" || streamModels.has("puter"));
  if (streamOrder.some((p) => p.slug === "puter")) {
    const { ensurePuterToken } = await import("./puter-team.server");
    await ensurePuterToken(admin);
  }
  let attempts = 0;
  const tried: string[] = [];
  for (const p of streamOrder as ScopedProvider[]) {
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
      ...(p.__own && scope ? { api_key: scope.keys[p.slug] } : {}),
    };
    const streamRouted = streamModels.get(p.slug);
    const upstreamReq = streamRouted ? { ...req, model: streamRouted } : providerRequest(req, p);

    if (!supportsNativeStream(row, upstreamReq)) {
      const res = await callProvider(row, upstreamReq);
      const latency = Date.now() - t0;
      if (!res.ok) {
        if (!p.__own) await recordFailure(admin, p, res, latency, upstreamReq.model);
        continue;
      }
      if (!p.__own) await recordSuccess(admin, p, latency, res.model, res.estTokens);
      if (scope && !p.__own) await (await import("./access.server")).countHouseUse(scope.userId);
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
      if (!p.__own) await recordFailure(admin, p, opened, Date.now() - t0, upstreamReq.model);
      continue;
    }
    if (scope && !p.__own) await (await import("./access.server")).countHouseUse(scope.userId);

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
        if (p.__own) return; // chave do membro: não mexe nas contas do provedor do admin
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
