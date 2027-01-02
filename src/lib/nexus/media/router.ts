// Media Queue — roteador com fila circular própria (imagem/vídeo e voz/TTS).
// Server-only. Não altera o Gateway (fila principal) nem a Project Queue.
import { hfQuotaMessage } from "../hf-quota";
import type { ProviderRow } from "../adapters";
import { GPU_PROVIDERS, KEYLESS_PROVIDERS, MEDIA_MODELS, queueOf, type MediaKind } from "./catalog";
import { callMedia, type MediaInput } from "./providers";
import {
  catalogModel,
  keyOf,
  loadMediaRotation,
  markUsed,
  nextAvailable,
  penalize,
  saveMediaRotation,
  syncMediaRotation,
} from "./rotation";
import { logActivity } from "../activity-log.server";

const BUCKET = "nexus-media";
const SIGNED_TTL = 60 * 60 * 24 * 365; // 1 ano

export interface MediaRunInput extends MediaInput {
  kind: MediaKind;
  source?: string;
  createdBy?: string | null;
  /** estudo de estilo (referência) a aplicar: id, "none" para nenhum; vazio = automático */
  styleRef?: string;
  /** força um modelo específico "provider|model" */
  forceKey?: string;
  maxAttempts?: number;
  /** bloqueia geradores abertos de qualidade inconsistente em trabalhos profissionais */
  allowKeyless?: boolean;
  /** provedores que não podem ser usados nesta chamada */
  excludeProviders?: string[];
  /** restringe a chamada a estes provedores */
  onlyProviders?: string[];
  /** clonagem: nunca trocar por voz genérica (o painel exige a voz enviada) */
  strictClone?: boolean;
  /** clonagem (Chatterbox): emoção 0.25–2 e semelhança×naturalidade (cfg) 0–1 */
  exaggeration?: number;
  cfg?: number;
}

export interface MediaRunResult {
  ok: boolean;
  jobId?: string;
  kind: MediaKind;
  queue: "media" | "voice";
  model?: string;
  provider?: string;
  url?: string;
  mime?: string;
  latencyMs?: number;
  attempts: number;
  fallbacks: number;
  tried: string[];
  error?: string;
  /** true quando a clonagem caiu para uma voz genérica */
  genericVoice?: boolean;
  /** o que os agentes da clonagem fizeram (idioma da amostra, partes refeitas) */
  notes?: string[];
}

function extFor(mime: string, kind: MediaKind) {
  if (mime.includes("png")) return "png";
  if (mime.includes("jpeg") || mime.includes("jpg")) return "jpg";
  if (mime.includes("webp")) return "webp";
  if (mime.includes("mp4")) return "mp4";
  if (mime.includes("webm")) return "webm";
  if (mime.includes("mpeg") || mime.includes("mp3")) return "mp3";
  if (mime.includes("wav")) return "wav";
  if (mime.includes("ogg")) return "ogg";
  return kind === "image" ? "png" : kind === "video" ? "mp4" : "mp3";
}

/** Chave do Pollinations: segredo POLLINATIONS_API_KEY ou o valor cadastrado na aba Provedores. */
export async function getPollinationsKey(admin: any): Promise<string> {
  if (process.env["POLLINATIONS_API_KEY"]) return process.env["POLLINATIONS_API_KEY"]!;
  const { data: row } = await admin
    .from("providers")
    .select("secret_name")
    .eq("slug", "pollinations")
    .maybeSingle();
  const value = String(row?.secret_name ?? "");
  return /^(sk|pk)_[A-Za-z0-9]+$/.test(value) ? value : process.env[value] || "";
}

async function activeProviders(admin: any): Promise<Map<string, ProviderRow>> {
  const { data } = await admin
    .from("providers")
    .select("slug, base_url, default_model, secret_name, enabled, status")
    .eq("enabled", true);
  const map = new Map<string, ProviderRow>();
  let puterOk: boolean | null = null;
  // V87: a chave de um provedor pode estar no AMBIENTE (nome MAIÚSCULO do segredo) OU cadastrada direto na
  // aba Provedores (a própria chave). Antes a mídia só lia do ambiente, então Gemini/Cloudflare/GPT
  // cadastrados na aba eram ignorados e sobrava SÓ o Pollinations. Agora resolve os dois jeitos.
  const resolveKey = (s: any) => {
    const v = String(s ?? "");
    if (!v) return "";
    return /^[A-Z][A-Z0-9_]*$/.test(v) ? (process.env[v] || "") : v;
  };
  for (const p of data ?? []) {
    let apiKey = "";
    if (p.slug === "puter") {
      // conta do Puter conectada na aba "Time do Puter" (e o time ligado)
      if (puterOk === null) {
        const T = await import("../puter-team.server");
        puterOk = Boolean(await T.ensurePuterToken(admin)) && (await T.puterSettings(admin)).enabled;
      }
      if (!puterOk || p.status === "no_credit") continue;
    } else if (GPU_PROVIDERS.has(p.slug)) {
      // Família de GPU grátis (kaggle, kaggle-hd, colab, lightning, saturn, paperspace).
      // Sem chave. Só precisa da URL do túnel no base_url.
      // Health-check: só entra na fila a que estiver no ar (aparece ativa sozinha quando
      // você liga o notebook; some quando desliga/fila, sem travar). É isso que dá o
      // failover — a Nexus usa QUALQUER uma que responder /health.
      if (!p.base_url) continue;
      const root = String(p.base_url).replace(/\/+$/, "").replace(/\/v1$/, "");
      try {
        const h = await Promise.race([
          fetch(`${root}/health`, { method: "GET" }),
          new Promise<Response>((_, rej) => setTimeout(() => rej(new Error("t")), 2500)),
        ]);
        if (!h.ok) continue;
      } catch {
        continue;
      }
    } else {
      apiKey = resolveKey(p.secret_name);
      if (!apiKey) continue;
    }
    if (p.status === "error") continue;
    map.set(p.slug, {
      slug: p.slug,
      base_url: p.base_url,
      default_model: p.default_model,
      secret_name: p.secret_name,
      ...(apiKey ? { apiKey } : {}),
    } as ProviderRow);
  }
  // Provedores abertos (sem chave) estão SEMPRE disponíveis — não dependem
  // de cadastro na tabela providers nem de segredo.
  // A chave do Pollinations pode estar como segredo ou cadastrada na aba Provedores.
  let pollinationsKey = process.env["POLLINATIONS_API_KEY"] || "";
  if (!pollinationsKey) {
    const { data: row } = await admin
      .from("providers")
      .select("secret_name")
      .eq("slug", "pollinations")
      .maybeSingle();
    const value = String(row?.secret_name ?? "");
    pollinationsKey = /^(sk|pk)_[A-Za-z0-9]+$/.test(value) ? value : process.env[value] || "";
  }
  for (const [slug, base] of Object.entries(KEYLESS_PROVIDERS)) {
    map.set(slug, {
      slug,
      base_url: base,
      default_model: null,
      secret_name: `__KEYLESS_${slug.toUpperCase()}`,
      ...(slug === "pollinations" && pollinationsKey ? { apiKey: pollinationsKey } : {}),
    } as ProviderRow);
  }
  if (false) {
    // modelo pago desativado
    map.set("lovable-ai", {
      slug: "lovable-ai",
      base_url: "https://ai.gateway.lovable.dev/v1",
      default_model: "openai/gpt-image-2.5-sunburst",
      secret_name: "LOVABLE_API_KEY",
    } as ProviderRow);
  }
  return map;
}

async function bumpStats(
  admin: any,
  kind: MediaKind,
  model: string,
  provider: string,
  ok: boolean,
  latency: number,
) {
  const { data } = await admin
    .from("mq_model_stats")
    .select("id, runs, successes, failures, total_latency_ms")
    .eq("kind", kind)
    .eq("model", model)
    .eq("provider_slug", provider)
    .maybeSingle();
  const payload = {
    kind,
    model,
    provider_slug: provider,
    runs: (data?.runs ?? 0) + 1,
    successes: (data?.successes ?? 0) + (ok ? 1 : 0),
    failures: (data?.failures ?? 0) + (ok ? 0 : 1),
    total_latency_ms: Number(data?.total_latency_ms ?? 0) + latency,
    updated_at: new Date().toISOString(),
  };
  if (data?.id) await admin.from("mq_model_stats").update(payload).eq("id", data.id);
  else await admin.from("mq_model_stats").insert(payload);
}

/** Executa um job de mídia com rotação circular e fallback automático. */
export async function runMedia(admin: any, input: MediaRunInput): Promise<MediaRunResult> {
  // V22: estilo aprendido das referências (imagem/vídeo): aplica a forma, nunca o conteúdo
  let styleName: string | null = null;
  if ((input.kind === "image" || input.kind === "video") && input.prompt && input.styleRef !== "none") {
    try {
      const { styleForPrompt } = await import("../media-ref.server");
      const st = await styleForPrompt(admin, input.kind, input.prompt, input.styleRef || null);
      if (st) {
        styleName = st.name;
        input = { ...input, prompt: `${input.prompt}\n\nVisual style: ${st.style}${st.negative ? `. Avoid: ${st.negative}` : ""}`.slice(0, 3800) };
      }
    } catch {
      /* sem estilo: segue normal */
    }
  }
  const queue = queueOf(input.kind);
  const started = Date.now();
  const tried: string[] = [];
  let attempts = 0;

  const { data: jobRow } = await admin
    .from("mq_jobs")
    .insert({
      kind: input.kind,
      prompt: input.prompt ?? input.text ?? null,
      status: "running",
      source: input.source ?? "panel",
      created_by: input.createdBy ?? null,
      started_at: new Date().toISOString(),
      meta: {
        voice: input.voice ?? null,
        language: input.language ?? null,
        sample_url: input.sampleUrl ?? null,
        resolution: input.resolution ?? null,
        aspect_ratio: input.aspectRatio ?? null,
        queue,
        style_ref: styleName,
      },
    })
    .select("id")
    .maybeSingle();
  const jobId = jobRow?.id as string | undefined;

  const fail = async (error: string): Promise<MediaRunResult> => {
    if (jobId)
      await admin
        .from("mq_jobs")
        .update({
          status: "failed",
          error,
          attempts,
          fallbacks: Math.max(0, attempts - 1),
          latency_ms: Date.now() - started,
          finished_at: new Date().toISOString(),
        })
        .eq("id", jobId);
    return {
      ok: false,
      jobId,
      kind: input.kind,
      queue,
      attempts,
      fallbacks: Math.max(0, attempts - 1),
      tried,
      error,
    };
  };

  const providers = await activeProviders(admin);
  for (const slug of input.excludeProviders ?? []) providers.delete(slug);
  if (input.onlyProviders?.length) {
    for (const slug of [...providers.keys()])
      if (!input.onlyProviders.includes(slug)) providers.delete(slug);
  }
  // Provedor aberto com chave cadastrada deixa de ser "sem chave" (sem marca d'água).
  const keyedOpen = new Set(
    [...providers.entries()]
      .filter(([, row]) => Boolean((row as ProviderRow & { apiKey?: string }).apiKey))
      .map(([slug]) => slug),
  );
  // Auto-start: se o pedido é SÓ pro Kaggle e o notebook está fora do ar, a Nexus liga
  // ele sozinha pela API do Kaggle. O usuário não precisa rodar nada na mão.
  if (input.onlyProviders?.length) {
    for (const slug of input.onlyProviders) {
      if ((slug === "kaggle" || slug === "kaggle-hd") && !providers.has(slug)) {
        const { startKaggle } = await import("./kaggle-start.server");
        const r = await startKaggle(slug);
        return await fail(
          r.ok ? "Kaggle ligando — tente de novo em 1-3 min." : `Kaggle: ${r.message}`,
        );
      }
    }
  }
  if (providers.size === 0) return await fail("Nenhum provedor ativo com segredo configurado");

  // Clonagem gratuita pelos Spaces do Hugging Face (Chatterbox/F5) — usada quando os
  // modelos de clone da fila não estão disponíveis ou falharam.
  let spacesError = "";
  type CloneOut =
    | { ok: true; bytes: Uint8Array; mime: string; model: string; notes?: string[] }
    | { ok: false; error: string };
  // Geração fora da fila (Spaces gratuitos do Hugging Face, modelos free do OmniRoute):
  // mesma gravação, registro e resposta da fila normal.
  const tryExternalMedia = async (
    provider: string,
    label: string,
    run: () => Promise<CloneOut>,
  ): Promise<MediaRunResult | null> => {
    attempts += 1;
    tried.push(`${provider}|${label}`);
    const t0 = Date.now();
    const r = await run();
    await logActivity(admin, {
      queue: "midia",
      caller: input.source ?? null,
      provider,
      model: r.ok ? r.model : label,
      success: r.ok,
      latencyMs: Date.now() - t0,
      error: r.ok ? null : r.error,
    });
    if (!r.ok) {
      spacesError = spacesError ? `${spacesError} | ${r.error}` : r.error;
      return null;
    }
    const path = `${input.kind}/${new Date().toISOString().slice(0, 10)}/${jobId ?? Date.now()}.${extFor(r.mime, input.kind)}`;
    const up = await admin.storage
      .from(BUCKET)
      .upload(path, r.bytes, { contentType: r.mime, upsert: true });
    if (up.error) return null;
    const signed = await admin.storage.from(BUCKET).createSignedUrl(path, SIGNED_TTL);
    const url = signed.data?.signedUrl ?? undefined;
    if (jobId)
      await admin
        .from("mq_jobs")
        .update({
          status: "succeeded",
          model: r.model,
          provider_slug: provider,
          attempts,
          fallbacks: attempts - 1,
          latency_ms: Date.now() - started,
          output_url: url,
          output_mime: r.mime,
          finished_at: new Date().toISOString(),
        })
        .eq("id", jobId);
    return {
      ok: true,
      jobId,
      kind: input.kind,
      queue,
      model: r.model,
      provider,
      url,
      mime: r.mime,
      notes: r.notes,
      latencyMs: Date.now() - started,
      attempts,
      fallbacks: attempts - 1,
      tried,
    };
  };

  const trySpacesClone = async () => {
    if (input.kind !== "voice_clone" || !input.sampleUrl || !input.text) return null;
    const sampleUrl = input.sampleUrl;
    const text = input.text;
    return tryExternalMedia("huggingface", "spaces-clone", async () => {
      const { cloneVoiceViaSpaces } = await import("./voice-clone-hf.server");
      return cloneVoiceViaSpaces(admin, {
        text,
        sampleUrl,
        language: input.language,
        exaggeration: input.exaggeration,
        cfg: input.cfg,
      });
    });
  };
  // Modelo gratuito do OmniRoute escolhido em IA → Especialidades (imagem ou narração).
  const tryOmniMedia = async (model: string) => {
    if (input.kind === "image" && input.prompt) {
      const prompt = input.prompt;
      const size = `${input.width ?? 1024}x${input.height ?? 1024}`;
      return tryExternalMedia("omniroute", model, async () => {
        const { omniImage } = await import("../ai/omni-media.server");
        return omniImage(model, prompt, size);
      });
    }
    if (input.kind === "tts" && input.text) {
      const text = input.text;
      return tryExternalMedia("omniroute", model, async () => {
        const { omniSpeech } = await import("../ai/omni-media.server");
        return omniSpeech(model, text, input.voice || "alloy");
      });
    }
    return null;
  };

  let state = await loadMediaRotation(admin, queue);
  state = syncMediaRotation(state, queue, new Set(providers.keys())).state;

  const maxAttempts = Math.min(6, Math.max(1, input.maxAttempts ?? 6));
  let candidates = nextAvailable(state, input.kind, maxAttempts).filter((entry) =>
    providers.has(entry.provider),
  );
  if (input.forceKey) {
    const forced = state.entries[input.forceKey];
    if (forced) candidates = [forced, ...candidates.filter((c) => c.key !== input.forceKey)];
  }
  if (candidates.length === 0) {
    const all = MEDIA_MODELS.filter((m) => m.kind === input.kind && providers.has(m.provider))
      .map((m) => state.entries[keyOf(m.provider, m.model)]!)
      .filter(Boolean);
    candidates = all.slice(0, maxAttempts);
  }
  // Último recurso: modelos sem chave nunca esgotam — sempre no fim da fila.
  if (input.allowKeyless !== false) {
    const keylessFallback = MEDIA_MODELS.filter(
      (m) => m.kind === input.kind && KEYLESS_PROVIDERS[m.provider] && providers.has(m.provider),
    )
      .map((m) => state.entries[keyOf(m.provider, m.model)])
      .filter((e): e is NonNullable<typeof e> => Boolean(e))
      .filter((e) => !candidates.some((c) => c.key === e.key));
    candidates = [...candidates, ...keylessFallback];
  } else {
    const keyed = MEDIA_MODELS.filter((m) => m.kind === input.kind && keyedOpen.has(m.provider))
      .map((m) => state.entries[keyOf(m.provider, m.model)])
      .filter((e): e is NonNullable<typeof e> => Boolean(e))
      .filter((e) => !candidates.some((c) => c.key === e.key));
    candidates = [...candidates, ...keyed].filter(
      (entry) => !KEYLESS_PROVIDERS[entry.provider] || keyedOpen.has(entry.provider),
    );
  }
  const minimumQuality = Math.max(0, Math.min(1, input.minQuality ?? 0));
  candidates = candidates.filter(
    (entry) => (catalogModel(entry.key)?.quality ?? 0) >= minimumQuality,
  );
  if (input.preferQuality) {
    candidates = [...candidates].sort((a, b) => {
      const quality = (catalogModel(b.key)?.quality ?? 0) - (catalogModel(a.key)?.quality ?? 0);
      return quality || (catalogModel(b.key)?.speed ?? 0) - (catalogModel(a.key)?.speed ?? 0);
    });
  }

  // IA → Especialidades: o modelo escolhido para este tipo de mídia vai para a frente da fila.
  const routeTargetsForKind = input.forceKey
    ? []
    : await (async () => {
        try {
          const { specialtyTargets } = await import("../ai/routes.server");
          return await specialtyTargets(admin, input.kind);
        } catch {
          return [];
        }
      })();
  if (routeTargetsForKind.length) {
    const front: typeof candidates = [];
    for (const t of routeTargetsForKind) {
      if (t.provider_slug === "omniroute") {
        const viaOmni = await tryOmniMedia(t.model_id);
        if (viaOmni) return viaOmni;
        continue;
      }
      if (input.kind === "voice_clone" && t.provider_slug === "huggingface") {
        const viaSpaces = await trySpacesClone();
        if (viaSpaces) return viaSpaces;
        continue;
      }
      const entry = state.entries[keyOf(t.provider_slug, t.model_id)];
      if (entry && providers.has(entry.provider) && !front.some((c) => c.key === entry.key))
        front.push(entry);
    }
    if (front.length)
      candidates = [...front, ...candidates.filter((c) => !front.some((f) => f.key === c.key))];
  }

  // Clonagem sem modelo disponível: em vez de falhar o fluxo do n8n, fala o
  // mesmo texto pela fila de TTS gratuita (áudio entregue, voz genérica).
  let genericVoice = false;
  if (candidates.length === 0 && input.kind === "voice_clone") {
    const viaSpaces = await trySpacesClone();
    if (viaSpaces) return viaSpaces;
    if (input.strictClone)
      return await fail(
        hfQuotaMessage(spacesError) ??
          (spacesError
            ? `Não foi possível clonar agora: ${spacesError.slice(0, 220)}`
            : "Nenhum clonador de voz disponível agora (fila e Spaces). Tente em alguns minutos."),
      );
    genericVoice = true;
    const ttsKeyless = MEDIA_MODELS.filter((m) => m.kind === "tts" && providers.has(m.provider))
      .map((m) => state.entries[keyOf(m.provider, m.model)])
      .filter((e): e is NonNullable<typeof e> => Boolean(e));
    candidates = ttsKeyless.slice(0, maxAttempts);
  }

  if (candidates.length === 0)
    return await fail(`Nenhum modelo de ${input.kind} disponível nos provedores ativos`);

  let lastError = "";
  for (const entry of candidates) {
    const cat = catalogModel(entry.key);
    const row = providers.get(entry.provider);
    if (!cat || !row) continue;
    attempts += 1;
    tried.push(entry.key);

    state.activeKey = entry.key;
    await saveMediaRotation(admin, queue, state);
    if (jobId)
      await admin
        .from("mq_jobs")
        .update({ model: cat.model, provider_slug: cat.provider, attempts })
        .eq("id", jobId);

    const t0 = Date.now();
    const res = await callMedia(row, cat, input);
    const latency = Date.now() - t0;
    await bumpStats(admin, input.kind, cat.model, cat.provider, res.ok, latency);
    await logActivity(admin, {
      queue: input.source?.startsWith("design:") ? "designer" : "midia",
      caller: input.source ?? null,
      provider: cat.provider,
      model: cat.model,
      success: res.ok,
      latencyMs: latency,
      error: res.ok ? null : res.message,
    });

    if (!res.ok) {
      const reason =
        res.errorCode === "rate_limit" || res.errorCode === "no_credit" || res.errorCode === "auth"
          ? res.errorCode
          : res.errorCode === "bad_request" && input.kind !== "voice_clone"
            ? "bad_request"
            : "other";
      lastError = `${entry.key}: ${res.errorCode} ${String(res.message ?? "").slice(0, 200)}`;
      state = penalize(state, entry.key, reason as any);
      state.activeKey = null;
      await saveMediaRotation(admin, queue, state);
      continue;
    }

    const ext = extFor(res.mime, input.kind);
    const path = `${input.kind}/${new Date().toISOString().slice(0, 10)}/${jobId ?? Date.now()}.${ext}`;
    const up = await admin.storage
      .from(BUCKET)
      .upload(path, res.bytes, { contentType: res.mime, upsert: true });
    if (up.error) {
      state.activeKey = null;
      await saveMediaRotation(admin, queue, state);
      return await fail(`Falha ao salvar mídia: ${up.error.message}`);
    }
    const signed = await admin.storage.from(BUCKET).createSignedUrl(path, SIGNED_TTL);
    const url = signed.data?.signedUrl ?? null;

    state = markUsed(state, entry.key);
    state.activeKey = null;
    await saveMediaRotation(admin, queue, state);

    if (jobId)
      await admin
        .from("mq_jobs")
        .update({
          status: "succeeded",
          model: cat.model,
          provider_slug: cat.provider,
          attempts,
          fallbacks: attempts - 1,
          latency_ms: Date.now() - started,
          output_url: url,
          output_mime: res.mime,
          finished_at: new Date().toISOString(),
        })
        .eq("id", jobId);

    return {
      ok: true,
      jobId,
      kind: input.kind,
      queue,
      model: cat.model,
      provider: cat.provider,
      url: url ?? undefined,
      mime: res.mime,
      latencyMs: Date.now() - started,
      attempts,
      fallbacks: attempts - 1,
      tried,
      ...(genericVoice ? { genericVoice: true } : {}),
    };
  }

  if (input.kind === "voice_clone") {
    const viaSpaces = await trySpacesClone();
    if (viaSpaces) return viaSpaces;
  }

  return await fail(
    `Todos os modelos de ${input.kind} falharam (${tried.join(", ") || "nenhum"})${lastError ? ` · último erro: ${lastError}` : ""}`,
  );
}
