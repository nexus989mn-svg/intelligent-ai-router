// Nexus Design — server fns admin (aditivas, isoladas).
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function ensureAdmin(context: any) {
  const { requireAdmin } = await import("@/lib/nexus/security.server");
  await requireAdmin(context);
}

export const designListJobs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data, error } = await context.supabase
      .from("design_jobs")
      .select(
        "id, company_id, client_ref, kind, niche, brief, status, stage, priority, attempts, source, error, created_at, finished_at",
      )
      .order("created_at", { ascending: false })
      .limit(60);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const designRunnerHealth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { runnerHealth } = await import("@/lib/executor/api.server");
    const health = await runnerHealth();
    return { ...health, capability: "visual-research" as const };
  });

export const designGetJob = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => ({ id: String(d.id) }))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { data: job, error } = await context.supabase
      .from("design_jobs")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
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
  .inputValidator(
    (d: {
      brief: string;
      kind?: string;
      niche?: string;
      companyId?: string | null;
      clientRef?: string;
      spec?: Record<string, unknown>;
      priority?: number;
      intercept?: boolean;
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
        intercept: Boolean(d.intercept),
      };
    },
  )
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
        intercept: data.intercept,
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
  .inputValidator((d: { id: string; resume?: boolean }) => ({
    id: String(d.id),
    resume: Boolean(d?.resume),
  }))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { runDesignJob } = await import("./runner.server");
    return await runDesignJob(supabaseAdmin, data.id, { resume: data.resume });
  });

/** Salva a direção de arte corrigida na interceptação. */
export const designApproveFinal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => {
    if (!d?.id) throw new Error("Pedido obrigatório");
    return { id: String(d.id) };
  })
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { approveFinalDesign } = await import("./final-review.server");
    return await approveFinalDesign(supabaseAdmin, data.id, context.userId);
  });

/** Salva a direção de arte corrigida na interceptação. */
export const designSaveDirection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; direction: Record<string, unknown>; notes?: string }) => {
    if (!d?.direction || typeof d.direction !== "object") throw new Error("Direção inválida");
    return { id: String(d.id), direction: d.direction, notes: d.notes ? String(d.notes) : null };
  })
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { error } = await context.supabase
      .from("design_jobs")
      .update({ art_direction: data.direction as any, review_notes: data.notes })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Recria uma peça específica, com prompt editado pelo operador. */
export const designRegeneratePage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; page: number; prompt?: string }) => ({
    id: String(d.id),
    page: Number(d.page),
    prompt: d.prompt ? String(d.prompt) : undefined,
  }))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { regenerateDesignPage } = await import("./runner.server");
    return await regenerateDesignPage(supabaseAdmin, data.id, data.page, data.prompt);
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

export const designGenerateTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { niche: string; kind: string }) => ({
    niche: String(d?.niche ?? "")
      .trim()
      .slice(0, 100),
    kind: String(d?.kind ?? "logo")
      .trim()
      .slice(0, 40),
  }))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    if (!data.niche) throw new Error("Informe o nicho do teste");
    const { createDesignTestBrief } = await import("./test-brief.server");
    return await createDesignTestBrief(data.niche, data.kind);
  });
