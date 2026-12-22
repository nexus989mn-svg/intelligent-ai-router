// Agentes da Nexus + busca/criação de skills (somente admin).
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { AgentSpecSchema } from "./agents/agents";

async function ensureAdmin(context: any) {
  const { requireAdmin } = await import("./security.server");
  await requireAdmin(context);
}

export const agentsList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // V42: agentes são do admin; membro só vê se "Agentes" for liberado (ainda não disponível)
    const { getAccess } = await import("./access.server");
    const acc = await getAccess(context as any);
    if (!acc.isAdmin) return { rows: [], error: null };
    await ensureAdmin(context);
    const { data, error } = await (context.supabase as any)
      .from("nexus_agents")
      .select("id, slug, name, niche, spec, enabled, origin, uses, updated_at")
      .order("updated_at", { ascending: false });
    if (error) return { rows: [], error: error.message };
    return { rows: data ?? [], error: null };
  });

export const agentsDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ request: z.string().min(4).max(2000), research: z.boolean().default(true) })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { draftAgent } = await import("./agents/builder.server");
    return await draftAgent(supabaseAdmin, data.request, { research: data.research });
  });

const ProposalSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{2,60}$/),
  name: z.string().min(2).max(80),
  description: z.string().max(400).default(""),
  instructions: z.string().min(40).max(60_000),
  triggers: z.array(z.string().max(60)).max(30).default([]),
  origin: z.enum(["web", "nexus-gerada"]),
  source: z.string().max(500).optional(),
});

async function insertSkills(
  db: any,
  proposals: z.infer<typeof ProposalSchema>[],
  approved: string[],
) {
  const saved: string[] = [];
  for (const p of proposals) {
    let slug = p.slug;
    const { data: clash } = await db
      .from("nexus_skills")
      .select("slug")
      .eq("slug", slug)
      .maybeSingle();
    if (clash) slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`.slice(0, 60);
    const { error } = await db.from("nexus_skills").insert({
      slug,
      name: p.name,
      description: p.description,
      category: p.origin === "web" ? "importadas" : "criadas pela nexus",
      triggers: p.triggers,
      instructions: p.instructions,
      applies_to: ["chat"],
      enabled: approved.includes(p.slug),
      origin: p.origin,
      source_url: p.source ?? null,
    });
    if (!error) saved.push(slug);
  }
  const { invalidateSkillsCache } = await import("./skills.server");
  invalidateSkillsCache();
  return saved;
}

/** Salva o agente aprovado e as skills novas (ligadas só as que você aprovar). */
export const agentsCreate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        agent: AgentSpecSchema,
        proposals: z.array(ProposalSchema).max(6).default([]),
        approvedSkills: z.array(z.string()).max(6).default([]),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const db = context.supabase as any;
    const savedSkills = await insertSkills(db, data.proposals, data.approvedSkills);
    // slugs das skills podem ter mudado por conflito
    const skillSlugs = data.agent.skills.map((s) => {
      const idx = data.proposals.findIndex((p) => p.slug === s);
      return idx >= 0 ? (savedSkills[idx] ?? s) : s;
    });
    let slug = data.agent.slug;
    const { data: clash } = await db
      .from("nexus_agents")
      .select("slug")
      .eq("slug", slug)
      .maybeSingle();
    if (clash) slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`.slice(0, 60);
    const spec = { ...data.agent, slug, skills: skillSlugs };
    const { error } = await db
      .from("nexus_agents")
      .insert({ slug, name: spec.name, niche: spec.niche, spec, enabled: true, origin: "nexus" });
    if (error) throw new Error(error.message);
    return { ok: true, slug, savedSkills };
  });

export const agentsUpdate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ id: z.string().uuid(), agent: AgentSpecSchema, enabled: z.boolean().optional() })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    if (data.agent.model) {
      const { assertFreeTextModel } = await import("./ai/free-guard.server");
      await assertFreeTextModel(context.supabase, data.agent.model);
    }
    const patch: any = {
      name: data.agent.name,
      niche: data.agent.niche,
      spec: data.agent,
      updated_at: new Date().toISOString(),
    };
    if (typeof data.enabled === "boolean") patch.enabled = data.enabled;
    const { error } = await (context.supabase as any)
      .from("nexus_agents")
      .update(patch)
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const agentsToggle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), enabled: z.boolean() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { error } = await (context.supabase as any)
      .from("nexus_agents")
      .update({ enabled: data.enabled })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const agentsDelete = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { error } = await (context.supabase as any)
      .from("nexus_agents")
      .delete()
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ---------------- skills: buscar na web, importar e escrever ----------------
export const skillsWebSearch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ topic: z.string().min(2).max(200) }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { searchPublicSkills } = await import("./agents/builder.server");
    const found = await searchPublicSkills(data.topic, 5);
    return found.map((f) => ({
      name: f.name,
      description: f.description,
      url: f.url,
      preview: f.body.slice(0, 600),
      size: f.body.length,
    }));
  });

export const skillsImportUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ url: z.string().url().max(500) }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { importSkillFromUrl } = await import("./agents/builder.server");
    return await importSkillFromUrl(data.url);
  });

export const skillsWriteAI = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ topic: z.string().min(3).max(300), research: z.boolean().default(true) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let research = "";
    if (data.research) {
      try {
        const { researchWeb } = await import("./web/browse.server");
        const { buildWebContext } = await import("./web/web");
        const r = await researchWeb(`${data.topic} guia boas práticas passo a passo`, { pages: 2 });
        research = buildWebContext(r.pages, 2500);
      } catch {
        /* sem pesquisa */
      }
    }
    const { writeSkillWithAI } = await import("./agents/builder.server");
    return await writeSkillWithAI(supabaseAdmin, data.topic, research);
  });

/** Teste da navegação: pesquisa e mostra o que a Nexus leu. */
export const webTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ query: z.string().min(2).max(300) }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { researchWeb } = await import("./web/browse.server");
    const r = await researchWeb(data.query, { pages: 3 });
    return {
      engine: r.engine,
      onlySnippets: r.onlySnippets,
      pages: r.pages.map((p) => ({
        title: p.title,
        url: p.url,
        chars: p.text.length,
        preview: p.text.slice(0, 300),
      })),
    };
  });
