// IA → Provedores, Modelos, Especialidades e Consumo. Tudo por adição: nada aqui muda a
// fila atual enquanto o admin não escolher uma especialidade.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { SPECIALTIES, type SpecialtyId } from "./ai/specialties";

async function ensureAdmin(context: any) {
  const { requireAdmin } = await import("./security.server");
  await requireAdmin(context);
}

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

const missingTable = (e: any) =>
  Boolean(e) && /schema cache|does not exist|PGRST205|42P01/i.test(`${e.code} ${e.message}`);

/** Visão geral: provedores, OmniRoute, catálogo e rotas. */
export const aiOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { omniConfig } = await import("./ai/omniroute");
    const { MEDIA_MODELS, KEYLESS_PROVIDERS } = await import("./media/catalog");
    const { data: provs } = await admin
      .from("providers")
      .select(
        "id, slug, name, base_url, default_model, secret_name, enabled, status, queue_position, last_error, last_used_at, request_count, success_count, error_count, avg_response_ms",
      )
      .order("queue_position", { ascending: true });
    const providers = (provs ?? []).map((p: any) => ({
      ...p,
      hasKey: Boolean(process.env[p.secret_name]) || Boolean(KEYLESS_PROVIDERS[p.slug]),
      auth: KEYLESS_PROVIDERS[p.slug]
        ? "sem chave"
        : p.slug === "omniroute"
          ? "chave do gateway"
          : "chave de API",
      type: p.slug === "omniroute" ? "gateway self-hosted" : "API direta",
    }));
    let tablesReady = true;
    const catalogCounts: Record<string, { total: number; tested: number }> = {};
    const cat = await admin
      .from("nexus_model_catalog")
      .select("provider_slug, caps, status")
      .limit(5000);
    if (cat.error) tablesReady = !missingTable(cat.error);
    else
      for (const r of cat.data ?? []) {
        if (r.status === "sumiu") continue;
        const c = catalogCounts[r.provider_slug] ?? { total: 0, tested: 0 };
        catalogCounts[r.provider_slug] = c;
        c.total++;
        if (Object.values(r.caps ?? {}).includes("teste")) c.tested++;
      }
    const routesQ = await admin.from("nexus_specialty_routes").select("*");
    if (routesQ.error && missingTable(routesQ.error)) tablesReady = false;
    const media = MEDIA_MODELS.map((m) => ({
      kind: m.kind,
      provider_slug: m.provider,
      model_id: m.model,
      label: m.label,
      quality: m.quality,
    }));
    // Clonadores fora da fila de mídia.
    media.push({
      kind: "voice_clone",
      provider_slug: "huggingface",
      model_id: "spaces-chatterbox",
      label: "Hugging Face · Chatterbox (cota de GPU)",
      quality: 0.7,
    });
    return {
      providers,
      omni: omniConfig(),
      tablesReady,
      catalogCounts,
      routes: routesQ.data ?? [],
      specialties: SPECIALTIES,
      media,
    };
  });

/** Descobre os modelos de um provedor (ou de todos os ligados). */
export const aiDiscover = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { slug?: string }) =>
    z.object({ slug: z.string().max(60).optional() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { discoverModels, saveDiscovery } = await import("./ai/discovery.server");
    let q = admin
      .from("providers")
      .select("slug, name, base_url, default_model, secret_name, enabled");
    q = data.slug ? q.eq("slug", data.slug) : q.eq("enabled", true);
    const { data: provs } = await q;
    const results: {
      slug: string;
      ok: boolean;
      models?: number;
      gone?: number;
      error?: string;
      reason?: string;
    }[] = [];
    for (const p of provs ?? []) {
      const r = await discoverModels(p);
      if (!r.ok) {
        results.push({ slug: p.slug, ok: false, error: r.error, reason: r.reason });
        continue;
      }
      try {
        const s = await saveDiscovery(admin, p.slug, r.models);
        results.push({ slug: p.slug, ok: true, models: s.saved, gone: s.gone });
      } catch (e: any) {
        results.push({
          slug: p.slug,
          ok: false,
          reason: "erro",
          error: missingTable(e)
            ? "Falta criar as tabelas da IA (rode o SQL da fase 1)."
            : String(e?.message ?? e),
        });
      }
    }
    return { results };
  });

export const aiCatalog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { slug?: string }) =>
    z.object({ slug: z.string().max(60).optional() }).parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    let q = admin
      .from("nexus_model_catalog")
      .select(
        "provider_slug, model_id, name, context, caps, verified, free, pricing, status, last_seen_at",
      )
      .neq("status", "sumiu")
      .order("provider_slug")
      .order("model_id")
      .limit(3000);
    if (data.slug) q = q.eq("provider_slug", data.slug);
    const { data: rows, error } = await q;
    if (error) return { rows: [], error: missingTable(error) ? "tables" : error.message };
    return { rows: rows ?? [], error: null };
  });

/** Teste real de uma capacidade; o resultado fica salvo no catálogo. */
export const aiTestModel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { slug: string; model: string; test: string }) =>
    z
      .object({
        slug: z.string().min(1).max(60),
        model: z.string().min(1).max(200),
        test: z.enum(["chat", "code", "tools", "vision"]),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { data: p } = await admin
      .from("providers")
      .select("slug, base_url, default_model, secret_name")
      .eq("slug", data.slug)
      .maybeSingle();
    if (!p) throw new Error("Provedor não encontrado");
    const { testCapability } = await import("./ai/discovery.server");
    const r = await testCapability(p, data.model, data.test);
    try {
      const { data: row } = await admin
        .from("nexus_model_catalog")
        .select("caps, verified")
        .eq("provider_slug", data.slug)
        .eq("model_id", data.model)
        .maybeSingle();
      const caps = { ...(row?.caps ?? {}) };
      if (r.ok) caps[data.test] = "teste";
      else if (r.reason === "resposta_errada" && caps[data.test] !== "teste")
        delete caps[data.test];
      const verified = {
        ...(row?.verified ?? {}),
        [data.test]: { ok: r.ok, ms: r.ms, at: new Date().toISOString(), error: r.error },
      };
      const status =
        r.reason === "no_credit" ? "sem_credito" : r.reason === "auth" ? "sem_chave" : "disponivel";
      await admin.from("nexus_model_catalog").upsert(
        {
          provider_slug: data.slug,
          model_id: data.model,
          name: data.model,
          caps,
          verified,
          status,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "provider_slug,model_id" },
      );
    } catch {
      /* sem tabela: devolve só o resultado */
    }
    return r;
  });

const RouteTarget = z.object({
  provider_slug: z.string().min(1).max(60),
  model_id: z.string().min(1).max(200),
});

export const aiSaveRoute = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        specialty: z.enum(SPECIALTIES.map((s) => s.id) as [SpecialtyId, ...SpecialtyId[]]),
        provider_slug: z.string().max(60),
        model_id: z.string().max(200),
        fallbacks: z.array(RouteTarget).max(2).default([]),
        enabled: z.boolean().default(true),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { clearRouteCache } = await import("./ai/routes.server");
    // Só modelos gratuitos: o gateway da Nexus não usa nada pago.
    const spec = SPECIALTIES.find((x) => x.id === data.specialty)!;
    const targets = [
      ...(data.provider_slug && data.model_id
        ? [{ provider_slug: data.provider_slug, model_id: data.model_id }]
        : []),
      ...data.fallbacks,
    ];
    if (spec.source === "texto") {
      const { isFreeModel } = await import("./ai/capabilities");
      for (const t of targets) {
        if (data.specialty === "stt" && !["groq", "omniroute"].includes(t.provider_slug))
          throw new Error("Transcrição: escolha um modelo do Groq ou do OmniRoute.");
        const { data: row } = await admin
          .from("nexus_model_catalog")
          .select("free")
          .eq("provider_slug", t.provider_slug)
          .eq("model_id", t.model_id)
          .maybeSingle();
        if (!isFreeModel(t.provider_slug, t.model_id, row?.free))
          throw new Error(`${t.model_id} não está liberado para a Nexus.`);
      }
    } else {
      const { MEDIA_MODELS } = await import("./media/catalog");
      const { isFreeModel } = await import("./ai/capabilities");
      for (const t of targets) {
        let ok =
          (t.provider_slug === "huggingface" && t.model_id === "spaces-chatterbox") ||
          MEDIA_MODELS.some(
            (m) =>
              m.provider === t.provider_slug && m.model === t.model_id && m.kind === data.specialty,
          );
        // Modelos de mídia do OmniRoute: só os gratuitos com a capacidade certa.
        if (
          !ok &&
          t.provider_slug === "omniroute" &&
          (data.specialty === "image" || data.specialty === "tts")
        ) {
          const { data: row } = await admin
            .from("nexus_model_catalog")
            .select("free, caps")
            .eq("provider_slug", "omniroute")
            .eq("model_id", t.model_id)
            .maybeSingle();
          ok = Boolean(row?.caps?.[spec.needs]) && isFreeModel("omniroute", t.model_id, row?.free);
        }
        if (!ok) throw new Error(`${t.model_id} não está liberado para mídia.`);
      }
    }
    if (!data.provider_slug || !data.model_id) {
      const { error } = await admin
        .from("nexus_specialty_routes")
        .delete()
        .eq("specialty", data.specialty);
      if (error)
        throw new Error(missingTable(error) ? "Rode o SQL da fase 1 primeiro." : error.message);
    } else {
      const { error } = await admin
        .from("nexus_specialty_routes")
        .upsert({ ...data, updated_at: new Date().toISOString() }, { onConflict: "specialty" });
      if (error)
        throw new Error(missingTable(error) ? "Rode o SQL da fase 1 primeiro." : error.message);
    }
    clearRouteCache();
    return { ok: true };
  });

/** Consumo pelos registros de chamadas (os provedores quase nunca informam saldo). */
export const aiUsage = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { days?: number }) =>
    z.object({ days: z.number().int().min(1).max(30).default(7) }).parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    const since = new Date(Date.now() - data.days * 86400_000).toISOString();
    const { data: logs } = await admin
      .from("request_logs")
      .select(
        "ts, provider_slug, model, success, latency_ms, est_tokens, switch_reason, error, status",
      )
      .gte("ts", since)
      .order("ts", { ascending: false })
      .limit(10000);
    const { data: provs } = await admin.from("providers").select("slug, name, status, last_error");
    const { summarizeUsage } = await import("./ai/usage");
    return { days: data.days, ...summarizeUsage(logs ?? [], provs ?? []) };
  });

export const aiWakeOmniRoute = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { wakeOmniRoute } = await import("./ai/discovery.server");
    return wakeOmniRoute();
  });

/** Painel do OmniRoute: só o endereço (nunca a chave), só para o admin. */
export const aiOmniPanel = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { omniConfig, omniDashboardUrl } = await import("./ai/omniroute");
    const cfg = omniConfig();
    return {
      url: cfg.localhost ? null : omniDashboardUrl(cfg.baseUrl),
      configured: cfg.configured,
      missing: cfg.missing,
      localhost: cfg.localhost,
    };
  });

/** Skills ligadas a especialidade, modelo gratuito e ferramentas. */
export const skillBindingsList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { data, error } = await admin.from("nexus_skill_bindings").select("*");
    if (error) return { rows: [], error: missingTable(error) ? "tables" : error.message };
    return { rows: data ?? [], error: null };
  });

export const skillBindingSave = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        skill_slug: z.string().min(1).max(60),
        specialty: z
          .enum(SPECIALTIES.map((s) => s.id) as [SpecialtyId, ...SpecialtyId[]])
          .nullable(),
        provider_slug: z.string().max(60).nullable(),
        model_id: z.string().max(200).nullable(),
        tools: z
          .array(z.enum(["web", "image", "voice", "video", "agent"]))
          .max(5)
          .default([]),
        requirements: z.string().max(400).nullable(),
        limitations: z.string().max(400).nullable(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const admin = await db();
    if (data.provider_slug && data.model_id) {
      const { assertFreeTextModel } = await import("./ai/free-guard.server");
      await assertFreeTextModel(admin, {
        provider_slug: data.provider_slug,
        model_id: data.model_id,
      });
    }
    const row = {
      ...data,
      provider_slug: data.provider_slug && data.model_id ? data.provider_slug : null,
      model_id: data.provider_slug && data.model_id ? data.model_id : null,
      updated_at: new Date().toISOString(),
    };
    const { error } = await admin
      .from("nexus_skill_bindings")
      .upsert(row, { onConflict: "skill_slug" });
    if (error)
      throw new Error(
        missingTable(error)
          ? "Rode o SQL das skills (nexus_skill_bindings) primeiro."
          : error.message,
      );
    return { ok: true };
  });
