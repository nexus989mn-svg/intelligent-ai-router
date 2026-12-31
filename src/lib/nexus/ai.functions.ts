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
      name: p.slug === "devai" ? "Nexus X" : p.name,
      hasKey:
        p.slug === "devai"
          ? Boolean(process.env.DEVAI_GATEWAY_URL && (process.env.GATEWAY_API_KEY || process.env.DEVAI_GATEWAY_API_KEY))
          : p.secret_name === "KEYLESS" ||
            Boolean(process.env[p.secret_name]) ||
            Boolean(KEYLESS_PROVIDERS[p.slug]),
      auth: p.slug === "devai" || p.slug === "omniroute"
          ? "chave do gateway"
          : KEYLESS_PROVIDERS[p.slug] || p.secret_name === "KEYLESS"
            ? "sem chave"
            : "chave de API",
        type: p.slug === "devai"
          ? "gateway Oracle"
          : p.slug === "omniroute"
            ? "gateway self-hosted"
            : "API direta",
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
        if (p.slug === "devai") {
          const { error: activationError } = await admin
            .from("providers")
            .update({
              enabled: true,
              status: "active",
              last_error: null,
              last_error_at: null,
            })
            .eq("slug", "devai");

          if (activationError) throw new Error(activationError.message);
        }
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
        // Nexus X é um gateway próprio: pode usar os modelos autorizados pela conta,
        // mesmo quando o endpoint não publica metadados de preço/free.
        if (t.provider_slug !== "devai" && !isFreeModel(t.provider_slug, t.model_id, row?.free))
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
    const displayProviders = (provs ?? []).map((p: any) => p.slug === "devai" ? { ...p, name: "Nexus X" } : p);
    return { days: data.days, ...summarizeUsage(logs ?? [], displayProviders) };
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

/** Painel de recursos: o que funciona, o que travou e por quê, por área. */
export const aiResources = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const admin = await db();
    const { MEDIA_MODELS, KEYLESS_PROVIDERS } = await import("./media/catalog");
    const R = await import("./ai/resources");
    const since = new Date(Date.now() - 7 * 24 * 3600_000).toISOString();
    const [provsQ, logsQ, catQ, routeQ] = await Promise.all([
      admin.from("providers").select("slug,name,secret_name,enabled,status,last_error"),
      admin
        .from("request_logs")
        .select("provider_slug,model,success,ts,error,queue,status,caller")
        .gte("ts", since)
        .order("ts", { ascending: false })
        .limit(3000),
      admin
        .from("nexus_model_catalog")
        .select("provider_slug,model_id,free,status")
        .eq("free", true)
        .limit(5000),
      admin.from("nexus_specialty_routes").select("*").eq("specialty", "security").maybeSingle(),
    ]);
    const provs = new Map<string, any>((provsQ.data ?? []).map((p: any) => [p.slug, p]));
    const hasKey = (slug: string) =>
      Boolean(KEYLESS_PROVIDERS[slug]) ||
      provs.get(slug)?.secret_name === "KEYLESS" ||
      Boolean(provs.get(slug)?.secret_name && process.env[provs.get(slug).secret_name]);
    const logs = (logsQ.data ?? []) as any[];
    const base = (s: string | null) => String(s ?? "").replace(/:.*$/, "");
    const mediaUse = R.usageByKey(
      logs.filter((l) => l.queue === "midia"),
      (r) => `${base(r.provider_slug)}|${r.model}`,
    );
    const textUse = R.usageByKey(
      logs.filter((l) => l.queue !== "midia"),
      (r) => `${base(r.provider_slug)}|${r.model}`,
    );

    type Item = {
      name: string;
      provider: string;
      model: string;
      status: string;
      reason: string | null;
      action: string | null;
      ok: number;
      fail: number;
      lastTs: string | null;
      note?: string;
    };
    const item = (
      name: string,
      provider: string,
      model: string,
      u: any,
      extra: { paid?: boolean; note?: string; forceOk?: boolean } = {},
    ): Item => {
      const p = provs.get(provider);
      // Pollinations/gTTS (sem chave) e Hugging Face (Spaces com chave ou anônimo) não dependem
      // do botão ligado/desligado da fila de texto: a fila de mídia e o 3D usam assim mesmo.
      const independent =
        Boolean(KEYLESS_PROVIDERS[provider]) ||
        provider.startsWith("huggingface") ||
        provider === "nexus";
      const enabled = independent
        ? true
        : p
          ? p.enabled !== false && p.status !== "error"
          : undefined;
      const status = extra.forceOk
        ? "ok"
        : R.statusOf(u, {
            paid: extra.paid || R.PAID_PROVIDERS.has(provider),
            enabled,
            hasKey: independent ? true : hasKey(provider),
          });
      let d = status === "travado" ? R.diagnose(u?.lastError, provider) : null;
      if (status === "bloqueado")
        d =
          R.PAID_PROVIDERS.has(provider) || extra.paid
            ? { reason: "Provedor pago", action: "Fica fora da fila grátis." }
            : !hasKey(provider)
              ? {
                  reason: "Sem chave cadastrada",
                  action: "Cadastre a chave do provedor no Lovable (Secrets).",
                }
              : (R.diagnose(p?.last_error ?? null, provider) ?? {
                  reason: "Provedor desligado na fila",
                  action: "Ligue em Provedores se quiser usar.",
                });
      if (status === "sem_uso")
        d = { reason: "Ainda não usado nos últimos 7 dias", action: "Use uma vez para confirmar." };
      return {
        name,
        provider,
        model,
        status,
        reason: d?.reason ?? null,
        action: d?.action ?? null,
        ok: u?.ok ?? 0,
        fail: u?.fail ?? 0,
        lastTs: u?.lastTs ?? null,
        note: extra.note,
      };
    };

    const areas: Record<string, Item[]> = { texto: [], audio: [], imagem: [], video: [], "3d": [] };

    // Texto: IAs chinesas grátis do catálogo (GLM, DeepSeek, Qwen, Kimi, MiniMax).
    const chinese = /glm|deepseek|qwen|kimi|minimax/i;
    const route = routeQ.data as any;
    const inSecurity = new Set(
      route
        ? [
            `${route.provider_slug}|${route.model_id}`,
            ...((route.fallbacks ?? []) as any[]).map((f) => `${f.provider_slug}|${f.model_id}`),
          ]
        : [],
    );
    for (const c of (catQ.data ?? []) as any[]) {
      if (c.status === "sumiu" || !chinese.test(c.model_id)) continue;
      const k = `${c.provider_slug}|${c.model_id}`;
      areas.texto!.push(
        item(c.model_id, c.provider_slug, c.model_id, textUse.get(k), {
          note: inSecurity.has(k) ? "Usado no Security Lab" : undefined,
        }),
      );
    }

    // Mídia: catálogo da fila de mídia.
    for (const m of MEDIA_MODELS) {
      const area = R.AREA_OF_KIND[m.kind];
      if (!area) continue;
      areas[area]!.push(
        item(m.label, m.provider, m.model, mediaUse.get(`${m.provider}|${m.model}`)),
      );
    }
    // Clonagem de voz pelos Spaces grátis (registrada com modelo próprio nos logs).
    const clone = mediaUse.get("huggingface|hf-space/chatterbox-multilingual");
    areas.audio!.push(
      item(
        "Clonagem de voz (Chatterbox, Hugging Face)",
        "huggingface",
        "hf-space/chatterbox-multilingual",
        clone,
      ),
    );

    // 3D: forma e textura por motor, mais a textura pela foto (sempre disponível).
    const engines: [string, string][] = [
      ["trellis-2", "TRELLIS.2"],
      ["hunyuan3d-2.1", "Hunyuan3D 2.1"],
      ["hunyuan3d-2.0", "Hunyuan3D 2.0"],
      ["hunyuan3d-2mini-turbo", "Hunyuan3D 2 mini"],
    ];
    const use3d = R.usageByKey(
      logs.filter((l) => l.caller === "painel-3d"),
      (r: any) => `${r.model}|${r.status}`,
    );
    for (const [id, label] of engines)
      for (const [st, stLabel] of [
        ["shape", "forma"],
        ["texture", "textura"],
      ] as const) {
        const u = use3d.get(`${id}|${st}`);
        if (st === "texture" && id === "hunyuan3d-2mini-turbo") continue;
        areas["3d"]!.push(item(`${label} — ${stLabel}`, "huggingface", id, u));
      }
    areas["3d"]!.push(
      item("Textura pela foto (sem GPU, no aparelho)", "nexus", "photo-paint", undefined, {
        forceOk: true,
        note: "Sempre disponível: projeta a foto no modelo. Frente fiel, lados aproximados.",
      }),
    );

    const order: Record<string, number> = { ok: 0, sem_uso: 1, travado: 2, bloqueado: 3 };
    return {
      areas: (Object.keys(areas) as (keyof typeof R.AREA_LABEL)[]).map((a) => {
        const items = areas[a]!.sort((x, y) => order[x.status]! - order[y.status]!);
        return {
          area: a,
          label: R.AREA_LABEL[a],
          ok: items.filter((i) => i.status === "ok").length,
          total: items.length,
          items,
        };
      }),
      securityRoute: route ? { provider: route.provider_slug, model: route.model_id } : null,
    };
  });
