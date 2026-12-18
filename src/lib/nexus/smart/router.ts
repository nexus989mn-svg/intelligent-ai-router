// Smart Routing — núcleo isolado: seleção do melhor modelo GRATUITO, fila própria,
// cache de decisões, memória de performance e fallback automático.
// Não usa runGateway nem altera providers/fila principal (apenas LEITURA de providers).
import {
  hasToolContext,
  type Tool,
  type ToolChoice,
  type ToolCall,
  type Usage,
} from "../tool-calling";
import { callProvider, type ChatMessage, type ProviderRow } from "../adapters";
import {
  FREE_MODELS,
  contextScore,
  profileFor,
  type FreeModel,
  type TaskKind,
  type TaskSize,
} from "./free-models";
import { cacheKey, classifySize, classifyTask } from "./classify";
import {
  applyRotation,
  clearActive,
  loadRotation,
  markUsed,
  setActive,
  rotateToEnd,
  saveRotation,
  syncRotation,
} from "./queue-state";
import {
  buildContinuityContext,
  continuityPrompt,
  validateTransition,
  type TransitionIssue,
} from "./transition-validator";

export interface SmartConfig {
  enabled: boolean;
  timeoutMs: number;
  concurrency: number;
  maxAttempts: number;
  cacheTtlMs: number;
}

export const DEFAULT_CONFIG: SmartConfig = {
  enabled: true,
  timeoutMs: 60_000,
  concurrency: 2,
  maxAttempts: 4,
  cacheTtlMs: 3_600_000,
};

export async function getConfig(admin: any): Promise<SmartConfig> {
  const { data } = await admin
    .from("sr_settings")
    .select("value")
    .eq("key", "config")
    .maybeSingle();
  return { ...DEFAULT_CONFIG, ...((data?.value as Partial<SmartConfig>) ?? {}) };
}

type ProviderDb = {
  slug: string;
  name: string;
  base_url: string;
  default_model: string | null;
  secret_name: string;
  enabled: boolean;
  status: string;
};

export interface Candidate extends FreeModel {
  providerName: string;
  row: ProviderRow;
  score: number;
}

export async function listCandidates(
  admin: any,
  kind: TaskKind,
  size: TaskSize,
): Promise<Candidate[]> {
  const { data: providers } = await admin
    .from("providers")
    .select("slug, name, base_url, default_model, secret_name, enabled, status")
    .eq("enabled", true);

  const usable = ((providers ?? []) as ProviderDb[]).filter(
    (p) =>
      p.status !== "no_credit" &&
      p.secret_name &&
      (p.secret_name === "KEYLESS" || process.env[p.secret_name]),
  );
  const bySlug = new Map(usable.map((p) => [p.slug, p]));

  const { data: stats } = await admin
    .from("sr_model_stats")
    .select(
      "model, provider_slug, task_kind, runs, successes, failures, total_latency_ms, avg_quality",
    );

  const statKey = (m: string, p: string, k: string) => `${p}|${m}|${k}`;
  const statMap = new Map<string, any>();
  for (const s of stats ?? []) statMap.set(statKey(s.model, s.provider_slug, s.task_kind), s);

  const prof = profileFor(kind);

  const out: Candidate[] = [];
  for (const fm of FREE_MODELS) {
    const p = bySlug.get(fm.provider);
    if (!p) continue;
    const base =
      fm.code * prof.code +
      fm.reasoning * prof.reasoning +
      fm.speed * prof.speed +
      contextScore(fm.context, size) * prof.context;

    const s =
      statMap.get(statKey(fm.model, fm.provider, kind)) ??
      statMap.get(statKey(fm.model, fm.provider, "general"));
    let memory = 0;
    if (s && s.runs > 0) {
      const successRate = s.successes / s.runs;
      const avgLatency = s.total_latency_ms / Math.max(1, s.runs);
      const latScore = 1 / (1 + avgLatency / 15000);
      memory =
        (successRate - 0.5) * 0.35 +
        (Number(s.avg_quality ?? 0.5) - 0.5) * 0.15 +
        (latScore - 0.5) * 0.1;
    }

    out.push({
      ...fm,
      providerName: p.name,
      row: {
        slug: p.slug,
        base_url: p.base_url,
        default_model: p.default_model,
        secret_name: p.secret_name,
      },
      score: Number((base + memory).toFixed(4)),
    });
  }
  return out.sort((a, b) => b.score - a.score);
}

async function bumpStats(
  admin: any,
  c: { model: string; provider: string },
  kind: TaskKind,
  patch: { success: boolean; latency: number; tokens: number; quality: number; fallback: boolean },
) {
  const { data: row } = await admin
    .from("sr_model_stats")
    .select("*")
    .eq("model", c.model)
    .eq("provider_slug", c.provider)
    .eq("task_kind", kind)
    .maybeSingle();
  if (!row) {
    await admin.from("sr_model_stats").insert({
      model: c.model,
      provider_slug: c.provider,
      task_kind: kind,
      runs: 1,
      successes: patch.success ? 1 : 0,
      failures: patch.success ? 0 : 1,
      fallbacks: patch.fallback ? 1 : 0,
      total_latency_ms: patch.latency,
      total_tokens: patch.tokens,
      avg_quality: patch.quality,
      last_used_at: new Date().toISOString(),
    });
    return;
  }
  const runs = row.runs + 1;
  await admin
    .from("sr_model_stats")
    .update({
      runs,
      successes: row.successes + (patch.success ? 1 : 0),
      failures: row.failures + (patch.success ? 0 : 1),
      fallbacks: row.fallbacks + (patch.fallback ? 1 : 0),
      total_latency_ms: Number(row.total_latency_ms) + patch.latency,
      total_tokens: Number(row.total_tokens) + patch.tokens,
      avg_quality: (Number(row.avg_quality) * row.runs + patch.quality) / runs,
      last_used_at: new Date().toISOString(),
    })
    .eq("id", row.id);
}

function qualityOf(text: string, kind: TaskKind) {
  if (!text) return 0;
  let q = 0.4;
  if (text.length > 300) q += 0.2;
  if (/```/.test(text)) q += 0.25;
  if (/\n/.test(text)) q += 0.1;
  if (kind === "docs" && text.length > 500) q += 0.05;
  return Math.min(1, q);
}

export interface SmartRunResult {
  ok: boolean;
  jobId: string;
  taskKind: TaskKind;
  taskSize: TaskSize;
  model?: string;
  provider?: string;
  providerName?: string;
  text?: string;
  toolCalls?: ToolCall[];
  finishReason?: string;
  usage?: Usage;
  latencyMs?: number;
  estTokens?: number;
  attempts: number;
  fallbacks: number;
  cached: boolean;
  tried: string[];
  transitions?: { from: string; to: string | null; issues: string[] }[];
  error?: string;
}

/**
 * Executa uma requisição na Project Queue (fila exclusiva do Smart Routing).
 * Totalmente independente do gateway principal.
 */
export async function runSmartRouting(
  admin: any,
  input: {
    prompt: string;
    messages?: ChatMessage[];
    tools?: Tool[];
    tool_choice?: ToolChoice;
    temperature?: number;
    maxTokens?: number;
    source?: string;
    createdBy?: string | null;
  },
): Promise<SmartRunResult> {
  const cfg = await getConfig(admin);
  const prompt = input.prompt;
  const kind = classifyTask(prompt);
  const size = classifySize(prompt);

  const { data: job } = await admin
    .from("sr_jobs")
    .insert({
      prompt: prompt.slice(0, 20000),
      task_kind: kind,
      task_size: size,
      status: "queued",
      source: input.source ?? "panel",
      created_by: input.createdBy ?? null,
    })
    .select("id")
    .single();
  const jobId = job?.id as string;

  const fail = async (error: string, extra: Partial<Record<string, any>> = {}) => {
    await admin
      .from("sr_jobs")
      .update({
        status: "failed",
        error: error.slice(0, 1000),
        finished_at: new Date().toISOString(),
        ...extra,
      })
      .eq("id", jobId);
    return {
      ok: false,
      jobId,
      taskKind: kind,
      taskSize: size,
      attempts: 0,
      fallbacks: 0,
      cached: false,
      tried: [],
      error,
    } as SmartRunResult;
  };

  if (!cfg.enabled) return fail("Smart Routing está desativado nas configurações");

  // Controle de concorrência da fila exclusiva
  const { count: running } = await admin
    .from("sr_jobs")
    .select("*", { count: "exact", head: true })
    .eq("status", "running");
  if ((running ?? 0) >= cfg.concurrency) {
    // aguarda vaga (fila) sem travar indefinidamente
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 800));
      const { count } = await admin
        .from("sr_jobs")
        .select("*", { count: "exact", head: true })
        .eq("status", "running");
      if ((count ?? 0) < cfg.concurrency) break;
    }
  }

  let candidates = await listCandidates(admin, kind, size);
  if (hasToolContext({ ...input, messages: input.messages ?? [] })) {
    // For tool turns prefer the current configured model, not stale catalog aliases.
    const seen = new Set<string>();
    candidates = candidates.flatMap((c) => {
      const model = c.row.default_model || c.model;
      const key = `${c.provider}:${model}`;
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ ...c, model }];
    });
  }
  if (candidates.length === 0) return fail("Nenhum modelo disponível nos provedores cadastrados");

  // Fila circular (Project Queue): sincroniza e ordena os modelos gratuitos disponíveis.
  let rotation = await loadRotation(admin);
  rotation = syncRotation(rotation, candidates).state;
  candidates = applyRotation(candidates, rotation);

  // Cache de decisão
  const key = cacheKey(prompt, kind, size);
  let cached = false;
  const { data: cacheRow } = await admin.from("sr_cache").select("*").eq("key", key).maybeSingle();
  if (cacheRow && (!cacheRow.expires_at || new Date(cacheRow.expires_at) > new Date())) {
    const preferred = (cacheRow.decision as any)?.model as string | undefined;
    if (preferred) {
      const idx = candidates.findIndex((c) => c.model === preferred);
      if (idx > 0) candidates = [candidates[idx]!, ...candidates.filter((_, i) => i !== idx)];
      if (idx >= 0) cached = true;
    }
    await admin
      .from("sr_cache")
      .update({ hits: (cacheRow.hits ?? 0) + 1 })
      .eq("key", key);
  }

  // IA → Especialidades → Programação: o modelo escolhido pelo admin vai primeiro; os
  // gratuitos do Smart Routing continuam como alternativa (fallback).
  try {
    const { specialtyTargets } = await import("../ai/routes.server");
    const targets = await specialtyTargets(admin, kind === "docs" ? "chat" : "code");
    if (targets.length) {
      const { data: provs } = await admin
        .from("providers")
        .select("slug, name, base_url, default_model, secret_name, enabled, status")
        .eq("enabled", true);
      const front: Candidate[] = [];
      for (const t of targets) {
        const p = (provs ?? []).find((x: any) => x.slug === t.provider_slug);
        if (
          !p ||
          p.status === "no_credit" ||
          (p.secret_name !== "KEYLESS" && !process.env[p.secret_name])
        )
          continue;
        const base = candidates.find((c) => c.provider === p.slug) ?? candidates[0];
        if (!base) continue;
        front.push({
          ...base,
          provider: p.slug,
          providerName: p.name,
          model: t.model_id,
          row: {
            slug: p.slug,
            base_url: p.base_url,
            default_model: t.model_id,
            secret_name: p.secret_name,
          },
          score: 999,
        });
      }
      if (front.length)
        candidates = [
          ...front,
          ...candidates.filter(
            (c) => !front.some((f) => f.provider === c.provider && f.model === c.model),
          ),
        ];
    }
  } catch {
    /* aditivo */
  }

  await admin
    .from("sr_jobs")
    .update({ status: "running", started_at: new Date().toISOString(), cached })
    .eq("id", jobId);

  const messages: ChatMessage[] = input.messages?.length
    ? input.messages
    : [
        {
          role: "system",
          content:
            "Você é o Nexus Smart Routing, especialista sênior em engenharia de software. Responda com código completo, correto e pronto para uso, em blocos de código bem formatados.",
        },
        { role: "user", content: prompt },
      ];

  const tried: string[] = [];
  let attempts = 0;
  let fallbacks = 0;
  let lastError = "";
  let accumulated = ""; // saída contínua (usuário vê uma única IA)
  let continuity: string | null = null; // contexto de continuidade p/ próximo modelo
  const transitions: { from: string; to: string | null; issues: string[] }[] = [];
  const limit = Math.max(
    1,
    Math.min(Math.max(cfg.maxAttempts, candidates.length), candidates.length),
  );
  let firstModel: Candidate | null = null;

  for (let i = 0; i < limit; i++) {
    const c = candidates[i]!;
    attempts++;
    tried.push(`${c.provider}:${c.model}`);
    const turnMessages: ChatMessage[] = continuity
      ? [
          ...messages,
          { role: "system", content: continuity },
          { role: "user", content: "Continue exatamente de onde parou." },
        ]
      : messages;
    // Status ATIVO na Project Queue enquanto o modelo executa.
    rotation = setActive(rotation, c.provider, c.model);
    await saveRotation(admin, rotation);
    const t0 = Date.now();
    const res = await Promise.race([
      callProvider(c.row, {
        model: c.model,
        messages: turnMessages,
        tools: input.tools,
        tool_choice: input.tool_choice,
        temperature: input.temperature ?? 0.3,
        max_tokens: input.maxTokens ?? (size === "large" ? 8000 : size === "medium" ? 4000 : 2000),
      }),
      new Promise<{ ok: false; status: number; errorCode: "timeout"; message: string }>((r) =>
        setTimeout(
          () =>
            r({
              ok: false,
              status: 408,
              errorCode: "timeout",
              message: "Timeout do Smart Routing",
            }),
          cfg.timeoutMs,
        ),
      ),
    ]);
    const latency = Date.now() - t0;
    rotation = clearActive(rotation);

    if (res.ok && hasToolContext({ ...input, messages })) {
      rotation = markUsed(rotation, c.provider, c.model);
      await saveRotation(admin, rotation);
      await admin
        .from("sr_jobs")
        .update({
          status: "succeeded",
          model: c.model,
          provider_slug: c.provider,
          attempts,
          fallbacks,
          latency_ms: latency,
          est_tokens: res.estTokens,
          result: JSON.stringify({ content: res.text, tool_calls: res.toolCalls }),
          finished_at: new Date().toISOString(),
        })
        .eq("id", jobId);
      await admin.from("request_logs").insert({
        queue: "project-queue",
        caller: input.source ?? "api",
        provider_slug: c.provider,
        model: c.model,
        success: true,
        status: "ok",
        latency_ms: latency,
        est_tokens: res.estTokens,
      });
      return {
        ok: true,
        jobId,
        taskKind: kind,
        taskSize: size,
        model: c.model,
        provider: c.provider,
        providerName: c.providerName,
        text: res.text,
        toolCalls: res.toolCalls,
        finishReason: res.finishReason,
        usage: res.usage,
        latencyMs: latency,
        estTokens: res.estTokens,
        attempts,
        fallbacks,
        cached,
        tried,
      };
    }

    if (res.ok && res.text?.trim()) {
      firstModel ??= c;
      const check = validateTransition(res.text);
      const piece = check.complete ? res.text : check.safeText;
      accumulated = accumulated ? `${accumulated}\n${piece}` : piece;

      const quality = qualityOf(accumulated, kind);
      await bumpStats(admin, { model: c.model, provider: c.provider }, kind, {
        success: true,
        latency,
        tokens: res.estTokens ?? 0,
        quality,
        fallback: i > 0,
      });
      rotation = markUsed(rotation, c.provider, c.model);

      const canContinue = !check.complete && i < limit - 1;
      if (canContinue) {
        // Transition Validator: só atua na troca entre modelos.
        const ctx = buildContinuityContext({ objective: prompt, accumulated, check });
        continuity = continuityPrompt(ctx);
        transitions.push({
          from: `${c.provider}:${c.model}`,
          to: `${candidates[i + 1]!.provider}:${candidates[i + 1]!.model}`,
          issues: check.issues.map((x) => x.detail),
        });
        rotation = rotateToEnd(rotation, c.provider, c.model, "rate_limit");
        fallbacks++;
        continue;
      }

      if (!check.complete && check.openFence) accumulated = `${accumulated}\n\`\`\``;

      await saveRotation(admin, rotation);
      await admin
        .from("sr_jobs")
        .update({
          status: "succeeded",
          model: c.model,
          provider_slug: c.provider,
          attempts,
          fallbacks,
          latency_ms: latency,
          est_tokens: res.estTokens ?? null,
          quality,
          result: accumulated.slice(0, 100000),
          finished_at: new Date().toISOString(),
        })
        .eq("id", jobId);
      await admin.from("sr_cache").upsert(
        {
          key,
          task_kind: kind,
          decision: {
            model: (firstModel ?? c).model,
            provider: (firstModel ?? c).provider,
            score: (firstModel ?? c).score,
          },
          expires_at: new Date(Date.now() + cfg.cacheTtlMs).toISOString(),
        },
        { onConflict: "key" },
      );

      return {
        ok: true,
        jobId,
        taskKind: kind,
        taskSize: size,
        model: c.model,
        provider: c.provider,
        providerName: c.providerName,
        text: accumulated,
        latencyMs: latency,
        estTokens: res.estTokens,
        attempts,
        fallbacks,
        cached,
        tried,
        transitions,
      };
    }

    fallbacks++;
    lastError = res.ok ? "Resposta vazia" : `${res.errorCode}: ${res.message}`;
    if (!res.ok) rotation = rotateToEnd(rotation, c.provider, c.model, res.errorCode);
    await bumpStats(admin, { model: c.model, provider: c.provider }, kind, {
      success: false,
      latency,
      tokens: 0,
      quality: 0,
      fallback: true,
    });
  }

  await saveRotation(admin, rotation);

  // Se houve saída parcial válida, entrega ao usuário como resposta contínua.
  if (accumulated.trim()) {
    const check = validateTransition(accumulated);
    const text = check.openFence ? `${accumulated}\n\`\`\`` : accumulated;
    await admin
      .from("sr_jobs")
      .update({
        status: "succeeded",
        attempts,
        fallbacks,
        result: text.slice(0, 100000),
        finished_at: new Date().toISOString(),
      })
      .eq("id", jobId);
    return {
      ok: true,
      jobId,
      taskKind: kind,
      taskSize: size,
      text,
      attempts,
      fallbacks,
      cached,
      tried,
      transitions,
    };
  }

  await admin
    .from("sr_jobs")
    .update({
      status: "failed",
      attempts,
      fallbacks,
      error: `Falhou após ${attempts} tentativa(s). Último erro: ${lastError}`.slice(0, 1000),
      finished_at: new Date().toISOString(),
    })
    .eq("id", jobId);

  return {
    ok: false,
    jobId,
    taskKind: kind,
    taskSize: size,
    attempts,
    fallbacks,
    cached,
    tried,
    transitions,
    error: `Falhou após ${attempts} tentativa(s). Último erro: ${lastError}`,
  };
}
