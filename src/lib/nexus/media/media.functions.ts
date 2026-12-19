// Media Queue / Voz — server fns admin isoladas (aditivas).
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function ensureAdmin(context: any) {
  const { requireAdmin } = await import("@/lib/nexus/security.server");
  await requireAdmin(context);
}

export const mqCatalog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { MEDIA_MODELS } = await import("./catalog");
    return MEDIA_MODELS;
  });

export const mqRotation = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d?: { queue?: "media" | "voice" }) => ({ queue: d?.queue ?? "media" }))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadMediaRotation, rotationView } = await import("./rotation");
    const state = await loadMediaRotation(supabaseAdmin, data.queue);
    const view = rotationView(state);
    return {
      queue: data.queue,
      updatedAt: state.updatedAt,
      total: view.length,
      available: view.filter((v) => v.available).length,
      cooling: view.filter((v) => !v.available).length,
      activeKey: state.activeKey ?? null,
      items: view,
    };
  });

export const mqRefreshQueue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d?: { queue?: "media" | "voice" }) => ({ queue: d?.queue ?? "media" }))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadMediaRotation, saveMediaRotation, syncMediaRotation, rotationView } =
      await import("./rotation");
    const { data: provs } = await supabaseAdmin
      .from("providers")
      .select("slug, secret_name, enabled, status")
      .eq("enabled", true);
    const allowed = new Set(
      (provs ?? []).filter((p: any) => process.env[p.secret_name]).map((p: any) => p.slug),
    );
    if (process.env["LOVABLE_API_KEY"]) allowed.add("lovable-ai");
    const state = await loadMediaRotation(supabaseAdmin, data.queue);
    const { state: next, added, removed } = syncMediaRotation(state, data.queue, allowed);
    await saveMediaRotation(supabaseAdmin, data.queue, next);
    return { added, removed, items: rotationView(next) };
  });

export const mqListJobs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d?: { queue?: "media" | "voice" }) => ({ queue: d?.queue ?? "media" }))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const kinds = data.queue === "media" ? ["image", "video"] : ["tts", "voice_clone"];
    const { data: jobs, error } = await context.supabase
      .from("mq_jobs")
      .select(
        "id, kind, prompt, status, model, provider_slug, attempts, fallbacks, latency_ms, output_url, output_mime, error, source, created_at, finished_at",
      )
      .in("kind", kinds)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    return jobs ?? [];
  });

export const mqMetrics = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data: jobs } = await context.supabase
      .from("mq_jobs")
      .select("kind, status, latency_ms, fallbacks")
      .limit(500);
    const { data: stats } = await context.supabase
      .from("mq_model_stats")
      .select("*")
      .order("runs", { ascending: false });
    const list = jobs ?? [];
    const ok = list.filter((j) => j.status === "succeeded");
    return {
      total: list.length,
      succeeded: ok.length,
      failed: list.filter((j) => j.status === "failed").length,
      byKind: ["image", "video", "tts", "voice_clone"].map((k) => ({
        kind: k,
        count: list.filter((j) => j.kind === k).length,
      })),
      avgLatencyMs: ok.length
        ? Math.round(ok.reduce((a, j) => a + (j.latency_ms ?? 0), 0) / ok.length)
        : 0,
      fallbacks: list.reduce((a, j) => a + (j.fallbacks ?? 0), 0),
      modelStats: (stats ?? []).map((s: any) => ({
        kind: s.kind,
        model: s.model,
        provider: s.provider_slug,
        runs: s.runs,
        successes: s.successes,
        failures: s.failures,
        avgLatencyMs: s.runs ? Math.round(Number(s.total_latency_ms) / s.runs) : 0,
      })),
    };
  });

export const mqGenerate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      kind: "image" | "video" | "tts" | "voice_clone";
      prompt?: string;
      text?: string;
      voice?: string;
      language?: string;
      sampleUrl?: string;
      seconds?: number;
      width?: number;
      height?: number;
      resolution?: "360p" | "720p" | "1080p" | "4k";
      aspectRatio?: "16:9" | "9:16";
      forceKey?: string;
    }) => {
      if (!["image", "video", "tts", "voice_clone"].includes(d?.kind))
        throw new Error("Modalidade inválida");
      const content = (d.prompt ?? d.text ?? "").trim();
      if (!content) throw new Error("Informe o prompt ou texto");
      if (content.length > 5000) throw new Error("Conteúdo muito longo");
      if (d.kind === "voice_clone" && !d.sampleUrl) throw new Error("Selecione uma voz clonada");
      return d;
    },
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { runMedia } = await import("./router");
    return await runMedia(supabaseAdmin, {
      kind: data.kind,
      prompt: data.prompt,
      text: data.text ?? data.prompt,
      voice: data.voice,
      language: data.language,
      sampleUrl: data.sampleUrl,
      seconds: data.seconds,
      width: data.width,
      height: data.height,
      resolution: data.resolution,
      aspectRatio: data.aspectRatio,
      forceKey: data.forceKey,
      source: "panel",
      createdBy: context.userId,
      strictClone: data.kind === "voice_clone",
    });
  });

export const mqListVoices = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data, error } = await context.supabase
      .from("mq_voices")
      .select(
        "id, name, description, sample_url, engine, language, provider, external_voice_id, status, sample_seconds, api_token, created_at",
      )
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const { freshVoiceSampleUrl } = await import("./voice-sample.server");
    return await Promise.all((data ?? []).map(async (voice) => ({
      ...voice,
      sample_url: voice.sample_url ? await freshVoiceSampleUrl(context.supabase, voice.sample_url) : "",
    })));
  });

/** Quais pontes premium estão configuradas (chaves presentes). */
export const mqBridgeStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { bridgeStatus } = await import("./bridge.server");
    return bridgeStatus();
  });

/** Vozes já existentes na conta do provedor premium (para reutilizar clones). */
export const mqBridgeVoices = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { provider: "elevenlabs" | "cartesia" }) => {
    if (d?.provider !== "elevenlabs" && d?.provider !== "cartesia")
      throw new Error("Provedor inválido");
    return d;
  })
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { bridgeListVoices } = await import("./bridge.server");
    return await bridgeListVoices(data.provider);
  });

/** Importa uma voz já existente no provedor premium para a aba de vozes. */
export const mqImportBridgeVoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      provider: "elevenlabs" | "cartesia";
      externalVoiceId: string;
      name: string;
      language?: string;
    }) => {
      if (d?.provider !== "elevenlabs" && d?.provider !== "cartesia")
        throw new Error("Provedor inválido");
      if (!d?.externalVoiceId) throw new Error("Selecione a voz no provedor");
      if (!d?.name?.trim()) throw new Error("Nome obrigatório");
      return d;
    },
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("mq_voices")
      .insert({
        name: data.name.trim(),
        description: `Importada de ${data.provider}`,
        language: (data.language ?? "pt").slice(0, 5),
        engine: data.provider,
        provider: data.provider,
        external_voice_id: data.externalVoiceId,
        status: "ready",
        sample_url: "",
        created_by: context.userId,
      })
      .select("id, name, provider, external_voice_id, language")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return row;
  });

export const mqCreateVoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      name: string;
      description?: string;
      language?: string;
      engine?: string;
      provider?: "free" | "elevenlabs" | "cartesia";
      seconds?: number;
      fileName: string;
      fileBase64: string;
      contentType: string;
    }) => {
      if (!d?.name?.trim()) throw new Error("Nome obrigatório");
      if (!d?.fileBase64) throw new Error("Envie uma amostra de áudio da voz");
      if (d.fileBase64.length > 12_000_000) throw new Error("Amostra muito grande (máx. ~8MB)");
      if (typeof d.seconds === "number" && d.seconds > 0 && d.seconds < 6)
        throw new Error("Amostra muito curta: grave ao menos 6 segundos (ideal 15-60s)");
      return d;
    },
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { b64ToBytes } = await import("./providers");
    const provider = data.provider ?? "free";
    const bytes = b64ToBytes(data.fileBase64);
    const { assertFileKind } = await import("../file-validation");
    const kind = assertFileKind(bytes, ["wav", "mp3", "ogg", "flac", "mp4", "webm"]);
    const contentType = kind === "mp3" ? "audio/mpeg" : kind === "mp4" ? "audio/mp4" : `audio/${kind}`;
    const extension = kind === "mp3" ? "mp3" : kind === "mp4" ? "m4a" : kind;
    const path = `voices/${context.userId}/${Date.now()}-${crypto.randomUUID()}.${extension}`;
    const up = await supabaseAdmin.storage
      .from("nexus-media")
      .upload(path, bytes, { contentType, upsert: true });
    if (up.error) throw new Error(up.error.message);
    const signed = await supabaseAdmin.storage
      .from("nexus-media")
      .createSignedUrl(path, 300);

    let externalVoiceId: string | null = null;
    if (provider !== "free") {
      const { bridgeCloneVoice } = await import("./bridge.server");
      const res = await bridgeCloneVoice(provider, {
        name: data.name.trim(),
        description: data.description,
        language: data.language ?? "pt",
        bytes,
        fileName: path.split("/").pop()!,
        contentType,
      });
      if (!res.ok || !res.externalVoiceId)
        throw new Error(res.error ?? `Falha ao clonar em ${provider}`);
      externalVoiceId = res.externalVoiceId;
    }

    const { data: row, error } = await supabaseAdmin
      .from("mq_voices")
      .insert({
        name: data.name.trim(),
        description: data.description ?? null,
        language: (data.language ?? "pt").slice(0, 5),
        engine: provider === "free" ? (data.engine ?? "xtts") : provider,
        provider,
        external_voice_id: externalVoiceId,
        status: "ready",
        sample_seconds: data.seconds ?? null,
        sample_url: `storage://nexus-media/${path}`,
        created_by: context.userId,
      })
      .select(
        "id, name, description, sample_url, engine, language, provider, external_voice_id, status, sample_seconds, created_at",
      )
      .maybeSingle();
    if (error) throw new Error(error.message);
    // limpeza automática: se a amostra tiver ruído ou som de fundo, a versão limpa substitui
    if (row && provider === "free") {
      const { startVoicePrep } = await import("../gh-jobs.server");
      await startVoicePrep(supabaseAdmin as any, row as any);
    }
    return row ? { ...row, sample_url: signed.data?.signedUrl ?? "" } : row;
  });

export const mqDeleteVoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => {
    if (!d?.id) throw new Error("ID obrigatório");
    return d;
  })
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("mq_voices")
      .select("provider, external_voice_id")
      .eq("id", data.id)
      .maybeSingle();
    if (row?.external_voice_id && (row.provider === "elevenlabs" || row.provider === "cartesia")) {
      const { bridgeDeleteVoice } = await import("./bridge.server");
      await bridgeDeleteVoice(row.provider, row.external_voice_id);
    }
    const { error } = await supabaseAdmin.from("mq_voices").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Fala com uma voz clonada (usa a ponte premium quando a voz for de lá). */
export const mqSpeakVoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      voiceId: string;
      text: string;
      language?: string;
      exaggeration?: number;
      cfg?: number;
    }) => {
      if (!d?.voiceId) throw new Error("Selecione uma voz clonada");
      const text = (d.text ?? "").trim();
      if (!text) throw new Error("Informe o texto");
      if (text.length > 5000) throw new Error("Texto muito longo");
      const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
      return { ...d, text, exaggeration: num(d.exaggeration), cfg: num(d.cfg) };
    },
  )
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: voice, error } = await supabaseAdmin
      .from("mq_voices")
      .select("id, name, provider, external_voice_id, language, sample_url")
      .eq("id", data.voiceId)
      .maybeSingle();
    if (error || !voice) throw new Error("Voz não encontrada");

    const { isBridgeVoice, runBridgeSpeak } = await import("./bridge-run.server");
    if (isBridgeVoice(voice))
      return await runBridgeSpeak(supabaseAdmin, {
        voice: voice as any,
        text: data.text,
        language: data.language,
        source: "panel",
        createdBy: context.userId,
      });

    const { runMedia } = await import("./router");
    const { freshVoiceSampleUrl } = await import("./voice-sample.server");
    return await runMedia(supabaseAdmin, {
      kind: "voice_clone",
      text: data.text,
      language: data.language ?? voice.language ?? "pt",
      sampleUrl: await freshVoiceSampleUrl(supabaseAdmin, voice.sample_url),
      source: "panel",
      createdBy: context.userId,
      strictClone: true,
      exaggeration: data.exaggeration,
      cfg: data.cfg,
    });
  });
