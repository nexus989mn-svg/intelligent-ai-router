// Admin-only server functions for Nexus missions.
// Aditivo — não altera o gateway, providers, logs ou rotas existentes.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createMission } from "./engines/mission-engine";
import { aggregate } from "./engines/learning-engine";
import type { LearningRecord } from "./engines/types";

async function ensureAdmin(context: any) {
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error || !data) throw new Error("Forbidden");
}

export const missionsList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data, error } = await context.supabase
      .from("nexus_missions")
      .select("id, objective, status, created_at, finished_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const missionsGet = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { data: m, error } = await context.supabase
      .from("nexus_missions").select("*").eq("id", data.id).maybeSingle();
    if (error) throw new Error(error.message);
    const { data: steps } = await context.supabase
      .from("nexus_mission_steps").select("*")
      .eq("mission_id", data.id).order("step_order", { ascending: true });
    return { mission: m, steps: steps ?? [] };
  });

export const missionsCreate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { objective: string; defaultTool?: string }) => {
    const o = (d?.objective ?? "").toString().trim();
    if (!o) throw new Error("Objetivo obrigatório");
    if (o.length > 2000) throw new Error("Objetivo muito longo");
    return { objective: o, defaultTool: d.defaultTool };
  })
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const planned = createMission(data.objective, { defaultTool: data.defaultTool });
    const { data: m, error } = await context.supabase
      .from("nexus_missions")
      .insert({
        objective: planned.objective,
        status: planned.status,
        plan: planned.plan as any,
        context: (planned.context ?? {}) as any,
        created_by: context.userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const rows = planned.plan.map((s) => ({
      mission_id: m.id,
      step_order: s.order,
      type: s.type,
      tool: s.tool ?? null,
      status: s.status,
      input: (s.input ?? {}) as any,
    }));
    if (rows.length) {
      const { error: e2 } = await context.supabase.from("nexus_mission_steps").insert(rows as any);
      if (e2) throw new Error(e2.message);
    }
    return { id: m.id, steps: rows.length };
  });

export const missionsDelete = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    await context.supabase.from("nexus_mission_steps").delete().eq("mission_id", data.id);
    const { error } = await context.supabase.from("nexus_missions").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const learningStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data } = await context.supabase
      .from("nexus_learning")
      .select("tool, mission_type, success, duration_ms, quality")
      .order("created_at", { ascending: false })
      .limit(500);
    const records: LearningRecord[] = (data ?? []).map((r: any) => ({
      tool: r.tool,
      missionType: r.mission_type ?? undefined,
      success: r.success,
      durationMs: r.duration_ms ?? undefined,
      quality: r.quality != null ? Number(r.quality) : undefined,
    }));
    return { records: records.length, stats: aggregate(records) };
  });
