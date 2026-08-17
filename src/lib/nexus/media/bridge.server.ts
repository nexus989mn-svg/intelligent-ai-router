// Ponte de clonagem de voz premium (ElevenLabs / Cartesia).
// Server-only. Aditivo: não altera a fila de voz gratuita (XTTS/MeloTTS).

export type BridgeProvider = "elevenlabs" | "cartesia";

export interface BridgeResult {
  ok: boolean;
  externalVoiceId?: string;
  bytes?: Uint8Array;
  mime?: string;
  error?: string;
  status?: number;
}

const EL_BASE = "https://api.elevenlabs.io/v1";
const CA_BASE = "https://api.cartesia.ai";
const CA_VERSION = "2024-11-13";

export function bridgeKey(provider: BridgeProvider): string | undefined {
  return provider === "elevenlabs"
    ? process.env.ELEVENLABS_API_KEY
    : process.env.CARTESIA_API_KEY;
}

export function bridgeStatus() {
  return {
    elevenlabs: Boolean(process.env.ELEVENLABS_API_KEY),
    cartesia: Boolean(process.env.CARTESIA_API_KEY),
  };
}

async function fail(res: Response): Promise<BridgeResult> {
  const text = await res.text().catch(() => "");
  return { ok: false, status: res.status, error: text.slice(0, 500) || `HTTP ${res.status}` };
}

/** Cria uma voz clonada no provedor a partir de uma amostra de áudio. */
export async function bridgeCloneVoice(
  provider: BridgeProvider,
  opts: {
    name: string;
    description?: string;
    language?: string;
    bytes: Uint8Array;
    fileName: string;
    contentType: string;
  },
): Promise<BridgeResult> {
  const key = bridgeKey(provider);
  if (!key) return { ok: false, error: `Chave do ${provider} não configurada`, status: 401 };
  const blobPart = opts.bytes.slice().buffer as ArrayBuffer;
  const blob = new Blob([blobPart], { type: opts.contentType || "audio/wav" });

  if (provider === "elevenlabs") {
    const form = new FormData();
    form.append("name", opts.name);
    if (opts.description) form.append("description", opts.description);
    form.append("files", blob, opts.fileName || "sample.wav");
    const res = await fetch(`${EL_BASE}/voices/add`, {
      method: "POST",
      headers: { "xi-api-key": key },
      body: form,
    });
    if (!res.ok) return fail(res);
    const json: any = await res.json().catch(() => null);
    if (!json?.voice_id) return { ok: false, error: "Resposta sem voice_id", status: 502 };
    return { ok: true, externalVoiceId: String(json.voice_id) };
  }

  const form = new FormData();
  form.append("clip", blob, opts.fileName || "sample.wav");
  form.append("name", opts.name);
  form.append("description", opts.description ?? "Clonada via Nexus IA");
  form.append("language", (opts.language ?? "pt").slice(0, 2));
  form.append("mode", "similarity");
  form.append("enhance", "true");
  const res = await fetch(`${CA_BASE}/voices/clone`, {
    method: "POST",
    headers: { "X-API-Key": key, "Cartesia-Version": CA_VERSION },
    body: form,
  });
  if (!res.ok) return fail(res);
  const json: any = await res.json().catch(() => null);
  const id = json?.id ?? json?.voice_id;
  if (!id) return { ok: false, error: "Resposta sem id da voz", status: 502 };
  return { ok: true, externalVoiceId: String(id) };
}

/** Gera fala usando uma voz já clonada no provedor. */
export async function bridgeSpeak(
  provider: BridgeProvider,
  opts: { voiceId: string; text: string; language?: string },
): Promise<BridgeResult> {
  const key = bridgeKey(provider);
  if (!key) return { ok: false, error: `Chave do ${provider} não configurada`, status: 401 };

  if (provider === "elevenlabs") {
    const res = await fetch(
      `${EL_BASE}/text-to-speech/${opts.voiceId}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: { "xi-api-key": key, "Content-Type": "application/json" },
        body: JSON.stringify({
          text: opts.text,
          model_id: "eleven_multilingual_v2",
          voice_settings: { stability: 0.5, similarity_boost: 0.8, use_speaker_boost: true },
        }),
      },
    );
    if (!res.ok) return fail(res);
    return { ok: true, bytes: new Uint8Array(await res.arrayBuffer()), mime: "audio/mpeg" };
  }

  const res = await fetch(`${CA_BASE}/tts/bytes`, {
    method: "POST",
    headers: {
      "X-API-Key": key,
      "Cartesia-Version": CA_VERSION,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model_id: "sonic-2",
      transcript: opts.text,
      voice: { mode: "id", id: opts.voiceId },
      language: (opts.language ?? "pt").slice(0, 2),
      output_format: { container: "mp3", sample_rate: 44100, bit_rate: 128000 },
    }),
  });
  if (!res.ok) return fail(res);
  return { ok: true, bytes: new Uint8Array(await res.arrayBuffer()), mime: "audio/mpeg" };
}

/** Lista vozes existentes na conta do provedor (para reutilizar clones já criados). */
export async function bridgeListVoices(
  provider: BridgeProvider,
): Promise<{ ok: boolean; voices?: { id: string; name: string; kind?: string }[]; error?: string }> {
  const key = bridgeKey(provider);
  if (!key) return { ok: false, error: `Chave do ${provider} não configurada` };
  if (provider === "elevenlabs") {
    const res = await fetch(`${EL_BASE}/voices`, { headers: { "xi-api-key": key } });
    if (!res.ok) return { ok: false, error: (await res.text().catch(() => "")).slice(0, 300) };
    const json: any = await res.json().catch(() => null);
    return {
      ok: true,
      voices: (json?.voices ?? []).map((v: any) => ({
        id: String(v.voice_id),
        name: String(v.name ?? v.voice_id),
        kind: v.category ?? undefined,
      })),
    };
  }
  const res = await fetch(`${CA_BASE}/voices?limit=100`, {
    headers: { "X-API-Key": key, "Cartesia-Version": CA_VERSION },
  });
  if (!res.ok) return { ok: false, error: (await res.text().catch(() => "")).slice(0, 300) };
  const json: any = await res.json().catch(() => null);
  const arr = json?.data ?? json?.voices ?? [];
  return {
    ok: true,
    voices: arr.map((v: any) => ({
      id: String(v.id),
      name: String(v.name ?? v.id),
      kind: v.is_owner === false ? "library" : "cloned",
    })),
  };
}

/** Remove a voz no provedor (best-effort). */
export async function bridgeDeleteVoice(provider: BridgeProvider, voiceId: string) {
  const key = bridgeKey(provider);
  if (!key) return;
  try {
    if (provider === "elevenlabs")
      await fetch(`${EL_BASE}/voices/${voiceId}`, {
        method: "DELETE",
        headers: { "xi-api-key": key },
      });
    else
      await fetch(`${CA_BASE}/voices/${voiceId}`, {
        method: "DELETE",
        headers: { "X-API-Key": key, "Cartesia-Version": CA_VERSION },
      });
  } catch {
    /* ignora */
  }
}
