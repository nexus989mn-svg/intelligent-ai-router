// Execução da ponte premium (ElevenLabs / Cartesia): fala + upload + job.
// Server-only. Não interfere na fila gratuita de voz.
import { bridgeSpeak, type BridgeProvider } from "./bridge.server";

const BUCKET = "nexus-media";
const SIGNED_TTL = 60 * 60 * 24 * 365;

export interface BridgeVoiceRow {
  id: string;
  name: string;
  provider: string;
  external_voice_id: string | null;
  language: string | null;
}

export interface BridgeRunResult {
  ok: boolean;
  jobId?: string;
  kind: "voice_clone";
  queue: "voice";
  provider?: string;
  model?: string;
  url?: string;
  mime?: string;
  latencyMs?: number;
  attempts: number;
  fallbacks: number;
  tried: string[];
  error?: string;
}

export function isBridgeVoice(v: { provider?: string | null; external_voice_id?: string | null }) {
  return (
    (v?.provider === "elevenlabs" || v?.provider === "cartesia") && Boolean(v?.external_voice_id)
  );
}

/** Gera fala com uma voz clonada no provedor premium e salva no storage. */
export async function runBridgeSpeak(
  admin: any,
  opts: {
    voice: BridgeVoiceRow;
    text: string;
    language?: string;
    source?: string;
    createdBy?: string | null;
  },
): Promise<BridgeRunResult> {
  const provider = opts.voice.provider as BridgeProvider;
  const model = provider === "elevenlabs" ? "eleven_multilingual_v2" : "sonic-2";
  const started = Date.now();

  const { data: jobRow } = await admin
    .from("mq_jobs")
    .insert({
      kind: "voice_clone",
      prompt: opts.text,
      status: "running",
      model,
      provider_slug: provider,
      attempts: 1,
      source: opts.source ?? "panel",
      created_by: opts.createdBy ?? null,
      started_at: new Date().toISOString(),
      meta: { queue: "voice", bridge: provider, voice_id: opts.voice.id },
    })
    .select("id")
    .maybeSingle();
  const jobId = jobRow?.id as string | undefined;

  const base: BridgeRunResult = {
    ok: false,
    jobId,
    kind: "voice_clone",
    queue: "voice",
    provider,
    model,
    attempts: 1,
    fallbacks: 0,
    tried: [`${provider}|${model}`],
  };

  const res = await bridgeSpeak(provider, {
    voiceId: opts.voice.external_voice_id!,
    text: opts.text,
    language: opts.language ?? opts.voice.language ?? "pt",
  });

  const finishFail = async (error: string) => {
    if (jobId)
      await admin
        .from("mq_jobs")
        .update({
          status: "failed",
          error,
          latency_ms: Date.now() - started,
          finished_at: new Date().toISOString(),
        })
        .eq("id", jobId);
    return { ...base, error };
  };

  if (!res.ok || !res.bytes) return finishFail(res.error ?? "Falha na ponte de voz");

  const path = `tts/${new Date().toISOString().slice(0, 10)}/${jobId ?? Date.now()}.mp3`;
  const up = await admin.storage
    .from(BUCKET)
    .upload(path, res.bytes, { contentType: res.mime ?? "audio/mpeg", upsert: true });
  if (up.error) return finishFail(`Falha ao salvar áudio: ${up.error.message}`);
  const signed = await admin.storage.from(BUCKET).createSignedUrl(path, SIGNED_TTL);
  const url = signed.data?.signedUrl ?? undefined;

  if (jobId)
    await admin
      .from("mq_jobs")
      .update({
        status: "succeeded",
        output_url: url ?? null,
        output_mime: res.mime ?? "audio/mpeg",
        latency_ms: Date.now() - started,
        finished_at: new Date().toISOString(),
      })
      .eq("id", jobId);

  return { ...base, ok: true, url, mime: res.mime ?? "audio/mpeg", latencyMs: Date.now() - started };
}
