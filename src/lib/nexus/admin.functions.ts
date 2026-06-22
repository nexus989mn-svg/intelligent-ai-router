// Admin-only server functions for managing providers / running tests.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function ensureAdmin(context: any) {
  const { data, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (error || !data) throw new Error("Forbidden");
}

export const adminListProviders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data, error } = await context.supabase.from("providers").select("*").order("queue_position", { ascending: true });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const adminTestAllProviders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { validateProvider } = await import("./validator");

    const { data: providers } = await supabaseAdmin.from("providers").select("*").order("queue_position", { ascending: true });
    if (!providers) return { results: [] };

    const results: Array<{ slug: string; status: string; message?: string }> = [];
    for (const p of providers) {
      await supabaseAdmin.from("providers").update({ status: "testing" }).eq("id", p.id);
      const res = await pingProvider(p as any);
      if (res.ok) {
        await supabaseAdmin.from("providers").update({
          status: "active", enabled: true, last_used_at: new Date().toISOString(),
          last_error: null, last_error_at: null,
        }).eq("id", p.id);
        results.push({ slug: p.slug, status: "active" });
      } else {
        let nextStatus = "error";
        if (res.errorCode === "no_credit") nextStatus = "no_credit";
        await supabaseAdmin.from("providers").update({
          status: nextStatus as any,
          enabled: nextStatus === "no_credit",
          last_error: `${res.errorCode}: ${res.message}`.slice(0, 500),
          last_error_at: new Date().toISOString(),
        }).eq("id", p.id);
        results.push({ slug: p.slug, status: nextStatus, message: res.message });
      }
    }
    return { results };
  });

export const adminTestProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { pingProvider } = await import("./adapters");
    const { data: p } = await supabaseAdmin.from("providers").select("*").eq("id", data.id).single();
    if (!p) throw new Error("Provider not found");
    await supabaseAdmin.from("providers").update({ status: "testing" }).eq("id", p.id);
    const res = await pingProvider(p as any);
    if (res.ok) {
      await supabaseAdmin.from("providers").update({
        status: "active", enabled: true, last_error: null, last_error_at: null,
      }).eq("id", p.id);
      return { ok: true, message: "Provedor ativo" };
    }
    const nextStatus = res.errorCode === "no_credit" ? "no_credit" : "error";
    await supabaseAdmin.from("providers").update({
      status: nextStatus as any,
      last_error: `${res.errorCode}: ${res.message}`.slice(0, 500),
      last_error_at: new Date().toISOString(),
    }).eq("id", p.id);
    return { ok: false, message: res.message };
  });

export const adminToggleProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; enabled: boolean }) => d)
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { error } = await context.supabase.from("providers").update({
      enabled: data.enabled,
      status: data.enabled ? "active" : "disabled",
    }).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminReorderProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; direction: "up" | "down" }) => d)
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { data: list } = await context.supabase.from("providers").select("id, queue_position").order("queue_position", { ascending: true });
    if (!list) return { ok: false };
    const idx = list.findIndex((p: any) => p.id === data.id);
    if (idx === -1) return { ok: false };
    const swapIdx = data.direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= list.length) return { ok: false };
    const a = list[idx], b = list[swapIdx];
    await context.supabase.from("providers").update({ queue_position: b.queue_position }).eq("id", a.id);
    await context.supabase.from("providers").update({ queue_position: a.queue_position }).eq("id", b.id);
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
  .inputValidator((d: { slug: string; name: string; secret_name: string; base_url: string; default_model?: string }) => d)
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { data: maxRow } = await context.supabase.from("providers").select("queue_position").order("queue_position", { ascending: false }).limit(1).maybeSingle();
    const next = (maxRow?.queue_position ?? 0) + 1;
    const { error } = await context.supabase.from("providers").insert({
      slug: data.slug, name: data.name, secret_name: data.secret_name,
      base_url: data.base_url, default_model: data.default_model ?? null,
      queue_position: next,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminListLogs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data, error } = await context.supabase
      .from("request_logs").select("*").order("ts", { ascending: false }).limit(200);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const adminGetStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data: providers } = await context.supabase.from("providers").select("*").order("queue_position", { ascending: true });
    const { count: totalRequests } = await context.supabase.from("request_logs").select("*", { count: "exact", head: true });
    const { data: lastOk } = await context.supabase.from("request_logs").select("ts, provider_slug").eq("success", true).order("ts", { ascending: false }).limit(1).maybeSingle();
    const active = (providers ?? []).filter((p: any) => p.enabled && p.status === "active");
    return {
      providers: providers ?? [],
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
