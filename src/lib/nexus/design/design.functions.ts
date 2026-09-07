// Nexus Design — server fns admin (aditivas, isoladas).
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function ensureAdmin(context: any) {
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error || !data) throw new Error("Forbidden");
}

export const designListJobs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data, error } = await context.supabase
      .from("design_jobs")
      .select(
        "id, company_id, client_ref, kind, niche, brief, status, priority, attempts, source, error, created_at, finished_at",
      )
      .order("created_at", { ascending: false })
      .limit(60);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const designGetJob = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => ({ id: String(d.id) }))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { data: job, error } = await context.supabase
      .from("design_jobs").select("*").eq("id", data.id).maybeSingle();
    if (error) throw new Error(error.message);
    const { data: assets } = await context.supabase
      .from("design_assets")
      .select("id, label, page, kind, url, model, provider_slug, prompt, created_at")
      .eq("job_id", data.id)
      .order("page", { ascending: true });
    return { job, assets: assets ?? [] };
  });

export const designCreateJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: {
    brief: string; kind?: string; niche?: string; companyId?: string | null;
    clientRef?: string; spec?: Record<string, unknown>; priority?: number;
  }) => {
    const brief = String(d?.brief ?? "").trim();
    if (!brief) throw new Error("Descreva o pedido do cliente");
    if (brief.length > 4000) throw new Error("Pedido muito longo");
    return {
      brief,
      kind: d.kind ?? "catalog",
      niche: d.niche ?? null,
      companyId: d.companyId ?? null,
      clientRef: d.clientRef ?? null,
      spec: d.spec ?? {},
      priority: Math.min(9, Math.max(1, Number(d.priority ?? 5))),
    };
  })
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { data: job, error } = await context.supabase
      .from("design_jobs")
      .insert({
        brief: data.brief,
        kind: data.kind,
        niche: data.niche,
        company_id: data.companyId,
        client_ref: data.clientRef,
        spec: data.spec as any,
        priority: data.priority,
        source: "panel",
        created_by: context.userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: job.id as string };
  });

export const designRunJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => ({ id: String(d.id) }))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { runDesignJob } = await import("./runner.server");
    return await runDesignJob(supabaseAdmin, data.id);
  });

export const designProcessQueue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { processDesignQueue } = await import("./runner.server");
    return await processDesignQueue(supabaseAdmin);
  });

export const designDeleteJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => ({ id: String(d.id) }))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { error } = await context.supabase.from("design_jobs").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const designCompanies = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data } = await context.supabase
      .from("executor_companies")
      .select("id, name")
      .order("name", { ascending: true })
      .limit(100);
    return data ?? [];
  });
