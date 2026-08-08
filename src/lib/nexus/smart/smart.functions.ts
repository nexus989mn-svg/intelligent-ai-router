// Smart Routing — server fns admin (isoladas). Não alteram nada existente.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SmartConfig } from "./router";

async function ensureAdmin(context: any) {
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error || !data) throw new Error("Forbidden");
}

export const srListJobs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data, error } = await context.supabase
      .from("sr_jobs")
      .select(
        "id, prompt, task_kind, task_size, status, model, provider_slug, attempts, fallbacks, latency_ms, est_tokens, quality, error, cached, source, created_at, finished_at",
      )
      .order("created_at", { ascending: false })
      .limit(60);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const srGetJob = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { data: job, error } = await context.supabase
      .from("sr_jobs")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return job;
  });

export const srMetrics = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data: jobs } = await context.supabase
      .from("sr_jobs")
      .select("status, task_kind, model, latency_ms, est_tokens, fallbacks, created_at")
      .order("created_at", { ascending: false })
      .limit(500);
    const { data: stats } = await context.supabase
      .from("sr_model_stats")
      .select("*")
      .order("runs", { ascending: false });
    const { count: cacheCount } = await context.supabase
      .from("sr_cache")
      .select("*", { count: "exact", head: true });

    const list = jobs ?? [];
    const done = list.filter((j) => j.status === "succeeded");
    const failed = list.filter((j) => j.status === "failed");
    const queued = list.filter((j) => j.status === "queued" || j.status === "running");
    const totalLatency = done.reduce((a, j) => a + (j.latency_ms ?? 0), 0);
    const byModel = new Map<string, number>();
    const byTask = new Map<string, number>();
    for (const j of list) {
      if (j.model) byModel.set(j.model, (byModel.get(j.model) ?? 0) + 1);
      byTask.set(j.task_kind, (byTask.get(j.task_kind) ?? 0) + 1);
    }
    return {
      totalJobs: list.length,
      succeeded: done.length,
      failed: failed.length,
      queued: queued.length,
      successRate: list.length ? done.length / (done.length + failed.length || 1) : 0,
      avgLatencyMs: done.length ? Math.round(totalLatency / done.length) : 0,
      totalLatencyMs: totalLatency,
      totalTokens: list.reduce((a, j) => a + (j.est_tokens ?? 0), 0),
      fallbacks: list.reduce((a, j) => a + (j.fallbacks ?? 0), 0),
      cacheEntries: cacheCount ?? 0,
      topModels: [...byModel.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([model, count]) => ({ model, count })),
      byTask: [...byTask.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([task, count]) => ({ task, count })),
      modelStats: (stats ?? []).map((s) => ({
        model: s.model,
        provider: s.provider_slug,
        taskKind: s.task_kind,
        runs: s.runs,
        successes: s.successes,
        failures: s.failures,
        fallbacks: s.fallbacks,
        avgLatencyMs: s.runs ? Math.round(Number(s.total_latency_ms) / s.runs) : 0,
        totalTokens: Number(s.total_tokens),
        avgQuality: Number(s.avg_quality),
      })),
    };
  });

export const srListModels = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d?: { prompt?: string }) => ({ prompt: d?.prompt ?? "" }))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { listCandidates } = await import("./router");
    const { classifySize, classifyTask } = await import("./classify");
    const kind = data.prompt ? classifyTask(data.prompt) : "general";
    const size = data.prompt ? classifySize(data.prompt) : "small";
    const candidates = await listCandidates(supabaseAdmin, kind, size);
    return {
      taskKind: kind,
      taskSize: size,
      models: candidates.map((c) => ({
        model: c.model,
        label: c.label,
        provider: c.provider,
        providerName: c.providerName,
        score: c.score,
        code: c.code,
        reasoning: c.reasoning,
        speed: c.speed,
        context: c.context,
      })),
    };
  });

export const srRun = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { prompt: string; temperature?: number }) => {
    const p = (d?.prompt ?? "").toString().trim();
    if (!p) throw new Error("Prompt obrigatório");
    if (p.length > 20000) throw new Error("Prompt muito longo");
    return { prompt: p, temperature: d.temperature };
  })
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { runSmartRouting } = await import("./router");
    return await runSmartRouting(supabaseAdmin, {
      prompt: data.prompt,
      temperature: data.temperature,
      source: "panel",
      createdBy: context.userId,
    });
  });

export const srGetConfig = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getConfig } = await import("./router");
    const cfg = await getConfig(supabaseAdmin);
    return cfg;
  });

export const srUpdateConfig = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: Partial<SmartConfig>) => d ?? {})
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getConfig } = await import("./router");
    const current = await getConfig(supabaseAdmin);
    const next: SmartConfig = {
      enabled: data.enabled ?? current.enabled,
      timeoutMs: Math.min(300000, Math.max(5000, Number(data.timeoutMs ?? current.timeoutMs))),
      concurrency: Math.min(10, Math.max(1, Number(data.concurrency ?? current.concurrency))),
      maxAttempts: Math.min(10, Math.max(1, Number(data.maxAttempts ?? current.maxAttempts))),
      cacheTtlMs: Math.min(86400000, Math.max(0, Number(data.cacheTtlMs ?? current.cacheTtlMs))),
    };
    const { error } = await supabaseAdmin
      .from("sr_settings")
      .upsert(
        { key: "config", value: next as any, updated_at: new Date().toISOString() },
        { onConflict: "key" },
      );
    if (error) throw new Error(error.message);
    return next;
  });

export const srMaintenance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { op: "clear_cache" | "clear_history" | "reset_stats" }) => {
    if (!["clear_cache", "clear_history", "reset_stats"].includes(d?.op))
      throw new Error("Operação inválida");
    return d;
  })
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.op === "clear_cache") {
      await supabaseAdmin.from("sr_cache").delete().neq("key", "");
    } else if (data.op === "clear_history") {
      await supabaseAdmin.from("sr_jobs").delete().neq("status", "__none__");
    } else {
      await supabaseAdmin.from("sr_model_stats").delete().neq("model", "__none__");
    }
    return { ok: true };
  });

// ---- Project Queue: fila circular + atualizador inteligente (aditivo) ----
export const srRotation = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadRotation, rotationView } = await import("./queue-state");
    const state = await loadRotation(supabaseAdmin);
    const view = rotationView(state);
    return {
      updatedAt: state.updatedAt,
      total: view.length,
      available: view.filter((v) => v.available).length,
      cooling: view.filter((v) => !v.available).length,
      activeKey: state.activeKey ?? null,
      queue: view,
    };
  });

export const srRefreshQueue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { listCandidates } = await import("./router");
    const { loadRotation, saveRotation, syncRotation, rotationView } =
      await import("./queue-state");
    const candidates = await listCandidates(supabaseAdmin, "general", "medium");
    const state = await loadRotation(supabaseAdmin);
    const { state: next, added, removed } = syncRotation(state, candidates);
    await saveRotation(supabaseAdmin, next);
    return { added, removed, queue: rotationView(next) };
  });
