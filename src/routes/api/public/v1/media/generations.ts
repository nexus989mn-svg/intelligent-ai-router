// Media Queue — endpoint público unificado (imagem, vídeo, TTS, clone de voz).
// POST /api/public/v1/media/generations
// Header: Authorization: Bearer <NEXUS_GATEWAY_TOKEN>
import { createFileRoute } from "@tanstack/react-router";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, Accept, Origin",
  "Access-Control-Max-Age": "86400",
};

function authOk(req: Request) {
  const token = process.env.NEXUS_GATEWAY_TOKEN;
  if (!token) return false;
  return (req.headers.get("authorization") || "") === `Bearer ${token}`;
}

function json(data: unknown, init?: ResponseInit) {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: { "Content-Type": "application/json", ...CORS, ...(init?.headers || {}) },
  });
}

const KINDS = ["image", "video", "tts", "voice_clone"] as const;

export async function handleMediaRequest(request: Request, forcedKind?: (typeof KINDS)[number]) {
  if (!authOk(request)) return json({ error: { message: "Unauthorized" } }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (!body) return json({ error: { message: "JSON inválido" } }, { status: 400 });

  const kind = (forcedKind ?? body.kind ?? "image") as (typeof KINDS)[number];
  if (!KINDS.includes(kind))
    return json({ error: { message: `kind inválido (use ${KINDS.join(", ")})` } }, { status: 400 });

  const text = String(body.text ?? body.input ?? body.prompt ?? "").trim();
  if (!text) return json({ error: { message: "prompt/text obrigatório" } }, { status: 400 });

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { detectCaller } = await import("@/lib/nexus/caller");
  const caller = detectCaller(request, body);

  let sampleUrl: string | undefined = body.sample_url ?? undefined;
  if (kind === "voice_clone") {
    const voiceId = body.voice_id ?? body.voice;
    if (!sampleUrl && !voiceId)
      return json({ error: { message: "voice_id (voz clonada) obrigatório" } }, { status: 400 });
    if (voiceId) {
      const voiceValue = String(voiceId);
      const isUuid = /^[0-9a-f-]{36}$/i.test(voiceValue);
      const { data: v } = await supabaseAdmin
        .from("mq_voices")
        .select("id, name, provider, external_voice_id, language, sample_url")
        .eq(isUuid ? "id" : "name", voiceValue)
        .maybeSingle();
      if (!v) return json({ error: { message: "Voz clonada não encontrada" } }, { status: 404 });

      const { isBridgeVoice, runBridgeSpeak } = await import(
        "@/lib/nexus/media/bridge-run.server"
      );
      if (isBridgeVoice(v)) {
        const br = await runBridgeSpeak(supabaseAdmin, {
          voice: v as any,
          text,
          language: body.language ?? body.lang,
          source: caller === "unknown" ? "api" : caller,
        });
        if (!br.ok) return json({ error: { message: br.error } }, { status: 502 });
        return json({
          object: "media.generation",
          created: Math.floor(Date.now() / 1000),
          kind: br.kind,
          url: br.url,
          mime: br.mime,
          data: [{ url: br.url, mime: br.mime }],
          nexus: {
            queue: "voice-queue",
            caller,
            bridge: br.provider,
            job_id: br.jobId,
            model: br.model,
            provider: br.provider,
            attempts: br.attempts,
            fallbacks: br.fallbacks,
            latency_ms: br.latencyMs,
          },
        });
      }
      if (!v.sample_url)
        return json({ error: { message: "Voz sem amostra de áudio" } }, { status: 400 });
      const { freshVoiceSampleUrl } = await import("@/lib/nexus/media/voice-sample.server");
      sampleUrl = await freshVoiceSampleUrl(supabaseAdmin, v.sample_url);
    }
  }

  const { runMedia } = await import("@/lib/nexus/media/router");

  const result = await runMedia(supabaseAdmin, {
    kind,
    prompt: kind === "image" || kind === "video" ? text : undefined,
    text,
    voice: typeof body.voice === "string" ? body.voice : undefined,
    language: body.language ?? body.lang,
    sampleUrl,
    seconds: body.seconds ?? body.duration,
    width: body.width,
    height: body.height,
    resolution: body.resolution,
    aspectRatio: body.aspect_ratio ?? body.aspectRatio,
    source: caller === "unknown" ? "api" : caller,
  });

  if (!result.ok)
    return json(
      { error: { message: result.error, tried: result.tried, attempts: result.attempts } },
      { status: 502 },
    );

  return json({
    object: "media.generation",
    created: Math.floor(Date.now() / 1000),
    kind: result.kind,
    url: result.url,
    mime: result.mime,
    data: [{ url: result.url, mime: result.mime }],
    nexus: {
      queue: result.queue === "media" ? "media-queue" : "voice-queue",
      caller,
      job_id: result.jobId,
      model: result.model,
      provider: result.provider,
      attempts: result.attempts,
      fallbacks: result.fallbacks,
      latency_ms: result.latencyMs,
    },
  });
}

export const Route = createFileRoute("/api/public/v1/media/generations")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      POST: async ({ request }) => handleMediaRequest(request),
    },
  },
});
