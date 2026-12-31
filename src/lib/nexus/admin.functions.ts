// Admin-only server functions for managing providers / running tests.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function ensureAdmin(context: any) {
  const { requireAdmin } = await import("@/lib/nexus/security.server");
  await requireAdmin(context);
}

export const adminListProviders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data, error } = await context.supabase
      .from("providers")
      .select("*")
      .order("queue_position", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map((p: any) => p.slug === "devai" ? { ...p, name: "Nexus X" } : p);
  });

export const adminTestAllProviders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { validateProvider } = await import("./validator");

    const { data: providers } = await supabaseAdmin
      .from("providers")
      .select("*")
      .order("queue_position", { ascending: true });
    if (!providers) return { results: [] };

    const results: any[] = [];
    for (const p of providers) {
      const r = await validateProvider(supabaseAdmin, p as any);
      results.push({
        slug: p.slug,
        name: (p as any).name,
        status: r.final_status,
        picked_model: r.picked_model,
        pick_reason: r.pick_reason,
        models_total: r.models_total,
        models_free: r.models_free,
        models_paid: r.models_paid,
        is_limited: r.is_limited,
        latency_ms: r.test_latency_ms,
        message: r.message,
      });
    }
    return { results };
  });

export const adminTestProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { validateProvider } = await import("./validator");
    const { data: p } = await supabaseAdmin
      .from("providers")
      .select("*")
      .eq("id", data.id)
      .single();
    if (!p) throw new Error("Provider not found");
    const r = await validateProvider(supabaseAdmin, p as any);
    return {
      ok: r.final_status === "active",
      message: r.message,
      picked_model: r.picked_model,
      models_total: r.models_total,
      models_free: r.models_free,
    };
  });

export const adminToggleProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; enabled: boolean }) => d)
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { error } = await context.supabase
      .from("providers")
      .update({
        enabled: data.enabled,
        status: data.enabled ? "active" : "disabled",
      })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminReorderProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; direction: "up" | "down" }) => d)
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { data: list } = await context.supabase
      .from("providers")
      .select("id, queue_position")
      .order("queue_position", { ascending: true });
    if (!list) return { ok: false };
    const idx = list.findIndex((p: any) => p.id === data.id);
    if (idx === -1) return { ok: false };
    const swapIdx = data.direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= list.length) return { ok: false };
    const a = list[idx],
      b = list[swapIdx];
    await context.supabase
      .from("providers")
      .update({ queue_position: b.queue_position })
      .eq("id", a.id);
    await context.supabase
      .from("providers")
      .update({ queue_position: a.queue_position })
      .eq("id", b.id);
    return { ok: true };
  });

export const adminDeleteProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { error } = await context.supabase.from("providers").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminCreateProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      slug: string;
      name: string;
      secret_name: string;
      base_url: string;
      default_model?: string;
    }) => d,
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { data: maxRow } = await context.supabase
      .from("providers")
      .select("queue_position")
      .order("queue_position", { ascending: false })
      .limit(1)
      .maybeSingle();
    const next = (maxRow?.queue_position ?? 0) + 1;
    const { error } = await context.supabase.from("providers").insert({
      slug: data.slug,
      name: data.name,
      secret_name: data.secret_name,
      base_url: data.base_url,
      default_model: data.default_model ?? null,
      queue_position: next,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminUpdateProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      id: string;
      name?: string;
      secret_name?: string;
      base_url?: string;
      default_model?: string | null;
    }) => d,
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const patch: any = {};
    if (data.name !== undefined) patch.name = data.name;
    if (data.secret_name !== undefined) patch.secret_name = data.secret_name;
    if (data.base_url !== undefined) patch.base_url = data.base_url;
    if (data.default_model !== undefined) patch.default_model = data.default_model;
    const { error } = await context.supabase.from("providers").update(patch).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminGetGatewayConfig = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    return {
      token: process.env.NEXUS_GATEWAY_TOKEN ?? null,
      hasToken: !!process.env.NEXUS_GATEWAY_TOKEN,
    };
  });

export const adminGetSecretsStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data: providers } = await context.supabase
      .from("providers")
      .select("id, slug, secret_name");
    const status: Record<string, boolean> = {};
    for (const p of providers ?? []) {
      status[(p as any).id] =
        (p as any).secret_name === "KEYLESS" || !!process.env[(p as any).secret_name];
    }
    return status;
  });

export const adminClearLogs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { error } = await context.supabase.from("request_logs").delete().gt("ts", "1900-01-01");
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminListLogs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data, error } = await context.supabase
      .from("request_logs")
      .select("*")
      .order("ts", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const adminGetStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data: providers } = await context.supabase
      .from("providers")
      .select("*")
      .order("queue_position", { ascending: true });
    const { count: totalRequests } = await context.supabase
      .from("request_logs")
      .select("*", { count: "exact", head: true });
    const { data: lastOk } = await context.supabase
      .from("request_logs")
      .select("ts, provider_slug")
      .eq("success", true)
      .order("ts", { ascending: false })
      .limit(1)
      .maybeSingle();
    const active = (providers ?? []).filter((p: any) => p.enabled && p.status === "active");
    return {
      providers: (providers ?? []).map((p: any) => p.slug === "devai" ? { ...p, name: "Nexus X" } : p),
      totalRequests: totalRequests ?? 0,
      activeCount: active.length,
      totalProviders: providers?.length ?? 0,
      lastActivity: lastOk?.ts ?? null,
      currentProvider: active[0]?.name ?? null,
    };
  });

export const adminRunTestChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { prompt: string }) => d)
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { runGateway } = await import("./gateway");
    return runGateway(supabaseAdmin, {
      messages: [{ role: "user", content: data.prompt }],
      max_tokens: 256,
    });
  });

/** Visão geral das últimas 24h (dashboard e monitoramento), agregada no servidor. */
export const adminOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const [{ data: providers }, { data: logs }, { count: totalRequests }, { data: lastOk }] =
      await Promise.all([
        context.supabase
          .from("providers")
          .select("slug, name, status, enabled, queue_position, avg_response_ms, last_error")
          .order("queue_position"),
        context.supabase
          .from("request_logs")
          .select("ts, success, latency_ms, provider_slug, queue, switch_reason, error")
          .gte("ts", since)
          .order("ts", { ascending: false })
          .limit(5000),
        context.supabase.from("request_logs").select("*", { count: "exact", head: true }),
        context.supabase
          .from("request_logs")
          .select("ts")
          .eq("success", true)
          .order("ts", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
    const { buildOverview } = await import("./overview");
    const displayProviders = (providers ?? []).map((p: any) => p.slug === "devai" ? { ...p, name: "Nexus X" } : p);
    const o = buildOverview((logs ?? []) as any, displayProviders as any);
    return { ...o, totalRequests: totalRequests ?? 0, lastActivity: lastOk?.ts ?? null };
  });
