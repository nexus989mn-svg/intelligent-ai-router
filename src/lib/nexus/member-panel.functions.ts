// V44 — o painel próprio de cada membro: visão geral, monitoramento, registros, fila de provedores,
// chave de API pronta e skills. Tudo filtrado pelo dono no servidor.
// O admin abre o mesmo painel de qualquer membro ("Ver painel"), só para olhar (passa `userId`).
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

type Target = { userId: string; self: boolean; isAdmin: boolean; member: any };

/** De quem é o painel: o próprio membro, ou (só para o admin) o membro escolhido, sem poder mexer. */
async function target(context: any, userId?: string | null): Promise<Target> {
  const { getAccess } = await import("./access.server");
  const acc = await getAccess(context);
  if (userId && userId !== acc.userId) {
    if (!acc.isAdmin) throw new Error("Forbidden");
    const { requireAdmin } = await import("./security.server");
    await requireAdmin(context);
    const { data: m } = await (await db()).from("nexus_members").select("*").eq("user_id", userId).maybeSingle();
    if (!m) throw new Error("Membro não encontrado.");
    return { userId, self: false, isAdmin: true, member: m };
  }
  if (acc.isAdmin) throw new Error("O seu painel é o completo (este é o painel de membro).");
  if (!acc.member?.active) throw new Error("Forbidden: conta desativada ou sem acesso.");
  return { userId: acc.userId, self: true, isAdmin: false, member: acc.member };
}
const mustBeSelf = (t: Target) => {
  if (!t.self) throw new Error("Você está vendo o painel do membro: só ele pode mudar.");
};
const Who = z.object({ userId: z.string().uuid().nullish() }).default({});

/** Provedores que este membro pode ter na fila: as chaves dele, a extensão liberada e os gratuitos sem chave. */
async function availableProviders(d: any, t: Target) {
  const { userAiKeys, houseProviders, userQueue } = await import("./access.server");
  const [{ data: provs }, keys, house, order] = await Promise.all([
    d.from("providers").select("id, slug, name, enabled, secret_name, default_model, base_url").order("queue_position"),
    // chaves só para saber QUAIS existem (o valor não sai daqui)
    d.from("nexus_user_secrets").select("slug, last4").eq("user_id", t.userId).eq("kind", "ai"),
    t.member?.house_ai ? houseProviders(d) : Promise.resolve([] as string[]),
    userQueue(d, t.userId),
  ]);
  void userAiKeys;
  const mine = new Map(((keys?.data ?? keys ?? []) as any[]).map((k: any) => [k.slug, k.last4]));
  const rows = ((provs ?? []) as any[])
    .map((p) => {
      const kind = mine.has(p.slug) && p.secret_name !== "KEYLESS" ? "chave" : p.slug.startsWith("ext-") && house.includes(p.slug) && p.enabled ? "extensão" : p.secret_name === "KEYLESS" && p.enabled ? "gratuito" : null;
      if (!kind) return null;
      const o = order[p.slug];
      return {
        slug: p.slug as string,
        name: p.name as string,
        kind,
        last4: (mine.get(p.slug) as string | undefined) ?? null,
        enabled: o?.enabled !== false,
        position: o?.position ?? null,
        model: o?.model ?? null,
        defaultModel: (p.default_model as string | null) ?? null,
      };
    })
    .filter(Boolean) as { slug: string; name: string; kind: string; last4: string | null; enabled: boolean; position: number | null; model: string | null; defaultModel: string | null }[];
  // mesma ordem que o roteador usa
  const base = (r: (typeof rows)[number]) => (r.kind === "chave" ? 10 : r.kind === "extensão" ? 30 : 60);
  return rows
    .map((r, i) => ({ r, k: (r.position ?? 1000 + base(r)) * 1000 + i }))
    .sort((a, b) => a.k - b.k)
    .map((x, i) => ({ ...x.r, position: i + 1 }));
}

async function logsOf(d: any, userId: string, sinceIso: string, limit = 2000) {
  const { data } = await d
    .from("request_logs")
    .select("id, created_at, provider_slug, model, latency_ms, status, http_status, success, error, est_tokens")
    .eq("user_id", userId)
    .gte("created_at", sinceIso)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as any[];
}

export function summarize(rows: any[]) {
  const ok = rows.filter((r) => r.success).length;
  const lat = rows.filter((r) => r.success && r.latency_ms != null).map((r) => Number(r.latency_ms));
  const byProvider = new Map<string, { slug: string; ok: number; fail: number; latency: number[]; lastError: string | null; lastAt: string | null }>();
  for (const r of rows) {
    const p = byProvider.get(r.provider_slug) ?? { slug: r.provider_slug, ok: 0, fail: 0, latency: [] as number[], lastError: null as string | null, lastAt: null as string | null };
    if (r.success) {
      p.ok++;
      if (r.latency_ms != null) p.latency.push(Number(r.latency_ms));
    } else {
      p.fail++;
      p.lastError ??= r.error ?? r.status ?? "falhou";
    }
    p.lastAt ??= r.created_at;
    byProvider.set(r.provider_slug, p);
  }
  return {
    total: rows.length,
    ok,
    fail: rows.length - ok,
    successRate: rows.length ? Math.round((ok / rows.length) * 100) : null,
    avgLatency: lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : null,
    tokens: rows.reduce((a, r) => a + (Number(r.est_tokens) || 0), 0),
    providers: [...byProvider.values()]
      .map((p) => ({ slug: p.slug, ok: p.ok, fail: p.fail, avgLatency: p.latency.length ? Math.round(p.latency.reduce((a, b) => a + b, 0) / p.latency.length) : null, lastError: p.lastError, lastAt: p.lastAt }))
      .sort((a, b) => b.ok + b.fail - (a.ok + a.fail)),
  };
}

/** Por hora (últimas 24h) para o gráfico do monitoramento. */
export function hourly(rows: any[], now = Date.now()) {
  const out = Array.from({ length: 24 }, (_, i) => ({ hour: `${String(new Date(now - (23 - i) * 3600_000).getHours()).padStart(2, "0")}h`, ok: 0, fail: 0 }));
  for (const r of rows) {
    const ago = Math.floor((now - new Date(r.created_at).getTime()) / 3600_000);
    if (ago < 0 || ago > 23) continue;
    const b = out[23 - ago]!;
    if (r.success) b.ok++;
    else b.fail++;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Visão geral + monitoramento
// ---------------------------------------------------------------------------------------------
export const panelOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => Who.parse(d ?? {}))
  .handler(async ({ context, data }) => {
    const t = await target(context, data.userId);
    const d = await db();
    const now = Date.now();
    const [day, week, providers, projects, convs, apiKey] = await Promise.all([
      logsOf(d, t.userId, new Date(now - 86400_000).toISOString()),
      logsOf(d, t.userId, new Date(now - 7 * 86400_000).toISOString(), 5000),
      availableProviders(d, t),
      d.from("mq_jobs").select("id", { count: "exact", head: true }).eq("created_by", t.userId).eq("kind", "build"),
      d.from("nexus_conversations").select("id", { count: "exact", head: true }).eq("user_id", t.userId),
      d.from("nexus_api_keys").select("prefix, created_at, last_used_at").eq("owner_id", t.userId).is("revoked_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    const { FEATURES } = await import("./access.server");
    return {
      self: t.self,
      member: { email: t.member.email as string, name: (t.member.name as string | null) ?? null, features: (t.member.features ?? []) as string[], houseAi: Boolean(t.member.house_ai) },
      catalog: FEATURES,
      today: summarize(day),
      week: summarize(week),
      hourly: hourly(day, now),
      queue: { total: providers.length, active: providers.filter((p) => p.enabled).length, first: providers.find((p) => p.enabled)?.name ?? null },
      projects: projects.count ?? 0,
      conversations: convs.count ?? 0,
      api: apiKey.data ? { prefix: apiKey.data.prefix as string, lastUsedAt: (apiKey.data.last_used_at as string | null) ?? null } : null,
      recentErrors: day.filter((r) => !r.success).slice(0, 8),
    };
  });

// ---------------------------------------------------------------------------------------------
// Registros (logs)
// ---------------------------------------------------------------------------------------------
export const panelLogs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid().nullish(), onlyErrors: z.boolean().default(false), limit: z.number().int().min(10).max(500).default(100) }).parse(d ?? {}))
  .handler(async ({ context, data }) => {
    const t = await target(context, data.userId);
    let q = (await db())
      .from("request_logs")
      .select("id, created_at, provider_slug, model, latency_ms, status, http_status, success, error, est_tokens")
      .eq("user_id", t.userId)
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (data.onlyErrors) q = q.eq("success", false);
    const { data: rows, error } = await q;
    if (error) return { rows: [], error: /user_id/.test(error.message) ? "Rode o SQL da V44 para os registros por membro." : error.message };
    return { rows: rows ?? [], error: null };
  });

// ---------------------------------------------------------------------------------------------
// Fila de provedores do membro
// ---------------------------------------------------------------------------------------------
export const panelQueue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => Who.parse(d ?? {}))
  .handler(async ({ context, data }) => {
    const t = await target(context, data.userId);
    const d = await db();
    const [rows, day] = await Promise.all([availableProviders(d, t), logsOf(d, t.userId, new Date(Date.now() - 86400_000).toISOString())]);
    const stats = new Map(summarize(day).providers.map((p) => [p.slug, p]));
    return { self: t.self, rows: rows.map((r) => ({ ...r, stats: stats.get(r.slug) ?? null })) };
  });

export const panelQueueSave = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        items: z
          .array(z.object({ slug: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,40}$/), enabled: z.boolean(), model: z.string().trim().max(200).nullish() }))
          .max(80),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const t = await target(context, null);
    mustBeSelf(t);
    const d = await db();
    // só provedores que ele realmente pode ter (não dá para enfiar um provedor seu na fila dele)
    const allowed = new Set((await availableProviders(d, t)).map((p) => p.slug));
    const rows = data.items
      .filter((i) => allowed.has(i.slug))
      .map((i, idx) => ({ user_id: t.userId, slug: i.slug, enabled: i.enabled, position: idx + 1, model: i.model?.trim() || null, updated_at: new Date().toISOString() }));
    if (rows.length) {
      const { error } = await d.from("nexus_user_providers").upsert(rows, { onConflict: "user_id,slug" });
      if (error) throw new Error(/nexus_user_providers/.test(error.message) ? "Rode o SQL da V44 primeiro." : error.message);
    }
    return { ok: true, saved: rows.length };
  });

/** Validar provedor: chama um só provedor da fila dele com uma pergunta curta. */
export const panelTestProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ slug: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,40}$/) }).parse(d))
  .handler(async ({ context, data }) => {
    const t = await target(context, null);
    mustBeSelf(t);
    const d = await db();
    const row = (await availableProviders(d, t)).find((p) => p.slug === data.slug);
    if (!row) throw new Error("Esse provedor não está na sua fila.");
    const { gatewayAccessFor, runWithGatewayAccess } = await import("./access.server");
    const ga = await gatewayAccessFor(d, t.userId, t.member, false);
    // o teste ignora o liga/desliga: serve justamente para ver se vale ligar
    const access = ga ? { ...ga, order: { ...(ga.order ?? {}), [data.slug]: { enabled: true, position: 1, model: row.model } } } : ga;
    const { runGateway } = await import("./gateway");
    const t0 = Date.now();
    const r = await runWithGatewayAccess(access, () =>
      runGateway(d, { messages: [{ role: "user", content: "Responda só: ok" }], max_tokens: 8, temperature: 0 } as any, {
        targets: [{ provider_slug: data.slug, model_id: row.model ?? row.defaultModel ?? "" }],
        strictTargets: true,
      }),
    );
    return r.ok ? { ok: true, model: r.model, latencyMs: Date.now() - t0, error: null } : { ok: false, model: null, latencyMs: Date.now() - t0, error: r.error };
  });

// ---------------------------------------------------------------------------------------------
// Chave de API pronta (criada no primeiro acesso, guardada cifrada para ele ver de novo)
// ---------------------------------------------------------------------------------------------
import { createMemberKey } from "./member-api.server";

export const panelApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid().nullish(), rotate: z.boolean().default(false) }).parse(d ?? {}))
  .handler(async ({ context, data }) => {
    const t = await target(context, data.userId);
    const d = await db();
    const { data: saved } = await d.from("nexus_user_secrets").select("cipher, last4, label, updated_at").eq("user_id", t.userId).eq("kind", "api").eq("slug", "default").maybeSingle();
    if (!t.self) return { key: null, last4: (saved?.last4 as string | undefined) ?? null, createdAt: saved?.updated_at ?? null };
    if (data.rotate && saved?.label) await d.from("nexus_api_keys").update({ revoked_at: new Date().toISOString() }).eq("id", saved.label).eq("owner_id", t.userId);
    let key: string | null = null;
    if (saved && !data.rotate) {
      // a chave guardada ainda vale? (pode ter sido cancelada na aba API)
      const { data: k } = saved.label ? await d.from("nexus_api_keys").select("revoked_at").eq("id", saved.label).maybeSingle() : { data: null };
      if (k && !k.revoked_at) {
        const { open, bindOf } = await import("./vault.server");
        key = await open(saved.cipher, bindOf(t.userId, "api", "default")).catch(() => null);
      }
    }
    key ??= await createMemberKey(d, t.userId);
    return { key, last4: key.slice(-4), createdAt: new Date().toISOString() };
  });

// ---------------------------------------------------------------------------------------------
// Skills do membro (cópia das suas + as dele). O admin pode trazer uma skill dele para a Nexus principal.
// ---------------------------------------------------------------------------------------------
export const panelSkills = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => Who.parse(d ?? {}))
  .handler(async ({ context, data }) => {
    const t = await target(context, data.userId);
    const { memberSkills } = await import("./skills.server");
    return { self: t.self, rows: await memberSkills(await db(), t.userId) };
  });

const SkillIn = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,60}$/),
  name: z.string().trim().min(2).max(120),
  description: z.string().max(600).default(""),
  category: z.string().trim().max(40).default("geral"),
  triggers: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  instructions: z.string().trim().min(10).max(40000),
  enabled: z.boolean().default(true),
});

export const panelSkillSave = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => SkillIn.parse(d))
  .handler(async ({ context, data }) => {
    const t = await target(context, null);
    mustBeSelf(t);
    const d = await db();
    const row = { owner_id: t.userId, slug: data.slug, name: data.name, description: data.description, category: data.category || "geral", triggers: data.triggers, instructions: data.instructions, enabled: data.enabled, updated_at: new Date().toISOString() };
    const { error } = data.id
      ? await d.from("nexus_member_skills").update(row).eq("id", data.id).eq("owner_id", t.userId)
      : await d.from("nexus_member_skills").insert({ ...row, origin: "membro" });
    if (error) throw new Error(/duplicate|unique/i.test(error.message) ? "Já existe uma skill com esse identificador." : error.message);
    const { invalidateMemberSkills } = await import("./skills.server");
    invalidateMemberSkills(t.userId);
    return { ok: true };
  });

export const panelSkillToggle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), enabled: z.boolean().optional(), remove: z.boolean().optional() }).parse(d))
  .handler(async ({ context, data }) => {
    const t = await target(context, null);
    mustBeSelf(t);
    const d = await db();
    const q = data.remove
      ? d.from("nexus_member_skills").delete().eq("id", data.id).eq("owner_id", t.userId)
      : d.from("nexus_member_skills").update({ enabled: Boolean(data.enabled), updated_at: new Date().toISOString() }).eq("id", data.id).eq("owner_id", t.userId);
    const { error } = await q;
    if (error) throw new Error(error.message);
    const { invalidateMemberSkills } = await import("./skills.server");
    invalidateMemberSkills(t.userId);
    return { ok: true };
  });

/** Admin: traz uma skill do membro para a Nexus principal (com outro nome se já existir). */
export const panelSkillAdopt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { requireAdmin } = await import("./security.server");
    await requireAdmin(context);
    const d = await db();
    const { data: s } = await d.from("nexus_member_skills").select("slug, name, description, category, triggers, instructions, applies_to").eq("id", data.id).maybeSingle();
    if (!s) throw new Error("Skill não encontrada.");
    const { data: taken } = await d.from("nexus_skills").select("slug").like("slug", `${s.slug}%`);
    const used = new Set(((taken ?? []) as any[]).map((r) => r.slug));
    let slug = s.slug;
    for (let i = 2; used.has(slug); i++) slug = `${s.slug}-${i}`.slice(0, 60);
    const { error } = await d.from("nexus_skills").insert({ ...s, slug, origin: "membro", enabled: true });
    if (error) throw new Error(error.message);
    const { invalidateSkillsCache } = await import("./skills.server");
    invalidateSkillsCache();
    return { ok: true, slug };
  });
