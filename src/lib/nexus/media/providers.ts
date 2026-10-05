// Media Queue — chamadas reais aos provedores para imagem, vídeo, TTS e clone de voz.
// Server-only. Não altera os adapters de chat existentes.
import type { ProviderRow } from "../adapters";
import type { MediaModel } from "./catalog";

export type MediaErrorCode =
  | "auth"
  | "no_credit"
  | "rate_limit"
  | "timeout"
  | "unavailable"
  | "bad_request"
  | "unknown";

export type MediaCallResult =
  | { ok: true; bytes: Uint8Array; mime: string }
  | { ok: false; errorCode: MediaErrorCode; message: string; status: number };

export interface MediaInput {
  /** prompt de imagem/vídeo */
  prompt?: string;
  /** texto para TTS / clone */
  text?: string;
  voice?: string;
  language?: string;
  /** URL pública de amostra de voz (clone) */
  sampleUrl?: string;
  seconds?: number;
  width?: number;
  height?: number;
  /** qualidade mínima do catálogo, usada por fluxos profissionais */
  minQuality?: number;
  /** prioriza qualidade em vez da posição circular dentro dos candidatos aptos */
  preferQuality?: boolean;
}

const TIMEOUT_MS = 180_000;

function classify(status: number, body: string): MediaCallResult & { ok: false } {
  const lower = body.toLowerCase();
  let code: MediaErrorCode = "unknown";
  if (status === 401 || status === 403) code = "auth";
  else if (
    status === 402 ||
    lower.includes("insufficient") ||
    lower.includes("quota") ||
    lower.includes("billing") ||
    lower.includes("no credit")
  )
    code = "no_credit";
  else if (status === 429 || lower.includes("rate limit")) code = "rate_limit";
  else if (status === 408 || lower.includes("timeout")) code = "timeout";
  else if (status >= 500 || lower.includes("unavailable")) code = "unavailable";
  else if (status === 400 || status === 404 || status === 422) code = "bad_request";
  return { ok: false, status, errorCode: code, message: body.slice(0, 600) };
}

async function req(url: string, init: RequestInit): Promise<Response> {
  return await Promise.race([
    fetch(url, init),
    new Promise<Response>((_, rej) => setTimeout(() => rej(new Error("timeout")), TIMEOUT_MS)),
  ]);
}

export function b64ToBytes(b64: string): Uint8Array {
  const clean = b64.includes(",") && b64.startsWith("data:") ? b64.split(",")[1]! : b64;
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Empacota PCM 16-bit mono em WAV (usado pelo Gemini TTS). */
export function pcmToWav(pcm: Uint8Array, sampleRate = 24000): Uint8Array {
  const header = new ArrayBuffer(44);
  const v = new DataView(header);
  const w = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  w(0, "RIFF");
  v.setUint32(4, 36 + pcm.length, true);
  w(8, "WAVE");
  w(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, pcm.length, true);
  const out = new Uint8Array(44 + pcm.length);
  out.set(new Uint8Array(header), 0);
  out.set(pcm, 44);
  return out;
}

async function readBinaryOrJson(
  res: Response,
  pick: (json: any) => { data?: string; url?: string; mime?: string } | null,
): Promise<MediaCallResult> {
  const ctype = res.headers.get("content-type") || "";
  if (!res.ok) return classify(res.status, await res.text().catch(() => ""));
  if (!ctype.includes("json")) {
    const buf = new Uint8Array(await res.arrayBuffer());
    if (!buf.length)
      return { ok: false, status: 502, errorCode: "unavailable", message: "Resposta vazia" };
    return { ok: true, bytes: buf, mime: ctype || "application/octet-stream" };
  }
  const text = await res.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, status: 502, errorCode: "unavailable", message: text.slice(0, 400) };
  }
  const picked = pick(json);
  if (!picked) return classify(res.status === 200 ? 502 : res.status, text);
  if (picked.data) {
    const mime =
      picked.mime ??
      (picked.data.startsWith("data:")
        ? picked.data.slice(5, picked.data.indexOf(";"))
        : "application/octet-stream");
    return { ok: true, bytes: b64ToBytes(picked.data), mime };
  }
  if (picked.url) {
    const dl = await req(picked.url, { method: "GET" });
    if (!dl.ok) return classify(dl.status, await dl.text().catch(() => ""));
    return {
      ok: true,
      bytes: new Uint8Array(await dl.arrayBuffer()),
      mime: picked.mime ?? dl.headers.get("content-type") ?? "application/octet-stream",
    };
  }
  return { ok: false, status: 502, errorCode: "unavailable", message: "Sem mídia na resposta" };
}

/** Procura mídia em respostas JSON genéricas (DeepInfra inference, etc). */
function pickGeneric(json: any): { data?: string; url?: string; mime?: string } | null {
  const cand =
    json?.audio ??
    json?.audio_url ??
    json?.video_url ??
    json?.video ??
    json?.image ??
    json?.image_url ??
    json?.images?.[0] ??
    json?.output?.[0] ??
    json?.output ??
    json?.data?.[0]?.b64_json ??
    json?.data?.[0]?.url ??
    json?.result?.image ??
    json?.result?.audio ??
    json?.result?.video;
  if (typeof cand !== "string") return null;
  if (cand.startsWith("http")) return { url: cand };
  return { data: cand };
}

// ------------------------- CLOUDFLARE WORKERS AI -------------------------
async function cloudflareRun(
  key: string,
  model: string,
  body: Record<string, unknown>,
): Promise<MediaCallResult> {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!account)
    return { ok: false, status: 0, errorCode: "auth", message: "CLOUDFLARE_ACCOUNT_ID ausente" };
  const res = await req(
    `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
    },
  );
  return readBinaryOrJson(res, (json) => {
    if (json?.success === false)
      return null;
    const r = json?.result;
    const cand = r?.image ?? r?.audio ?? r?.video ?? (typeof r === "string" ? r : null);
    if (typeof cand !== "string") return null;
    return { data: cand };
  });
}

// ------------------------------ GEMINI ------------------------------
async function geminiGenerate(
  key: string,
  baseUrl: string,
  model: string,
  body: Record<string, unknown>,
): Promise<MediaCallResult> {
  const res = await req(`${baseUrl}/models/${model}:generateContent?key=${key}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) return classify(res.status, await res.text().catch(() => ""));
  const json: any = await res.json().catch(() => null);
  const parts = json?.candidates?.[0]?.content?.parts ?? [];
  const inline = parts.find((p: any) => p?.inlineData?.data)?.inlineData;
  if (!inline?.data)
    return {
      ok: false,
      status: 502,
      errorCode: "unavailable",
      message: JSON.stringify(json ?? {}).slice(0, 400),
    };
  const mime = String(inline.mimeType ?? "application/octet-stream");
  const bytes = b64ToBytes(inline.data);
  if (mime.startsWith("audio/L16") || mime.includes("pcm")) {
    const rate = Number(/rate=(\d+)/.exec(mime)?.[1] ?? 24000);
    return { ok: true, bytes: pcmToWav(bytes, rate), mime: "audio/wav" };
  }
  return { ok: true, bytes, mime };
}

// ------------------- POLLINATIONS (imagem, sem chave) -------------------
async function pollinationsImage(model: string, input: MediaInput): Promise<MediaCallResult> {
  const prompt = encodeURIComponent((input.prompt ?? "").slice(0, 1500));
  const params = new URLSearchParams({
    model,
    width: String(input.width ?? 1024),
    height: String(input.height ?? 1024),
    nologo: "true",
    seed: String(Math.floor(Math.random() * 1_000_000)),
  });
  const res = await req(`https://image.pollinations.ai/prompt/${prompt}?${params}`, {
    method: "GET",
    headers: { Accept: "image/*" },
  });
  if (!res.ok) return classify(res.status, await res.text().catch(() => ""));
  const mime = res.headers.get("content-type") || "";
  if (!mime.startsWith("image/")) {
    return { ok: false, status: 502, errorCode: "unavailable", message: "O provedor não devolveu uma imagem válida" };
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length < 40_000)
    return { ok: false, status: 502, errorCode: "unavailable", message: "Imagem vazia ou de qualidade insuficiente" };
  return { ok: true, bytes, mime };
}

// ------------------- GOOGLE TRANSLATE TTS (sem chave) -------------------
function splitForGtts(text: string): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const parts: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > 180) {
      if (cur) parts.push(cur.trim());
      cur = w;
    } else cur = `${cur} ${w}`;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts.slice(0, 40);
}

async function gttsSpeak(input: MediaInput): Promise<MediaCallResult> {
  const text = (input.text ?? input.prompt ?? "").trim();
  if (!text) return { ok: false, status: 400, errorCode: "bad_request", message: "Texto vazio" };
  const lang = (input.language ?? "pt").slice(0, 5);
  const chunks = splitForGtts(text);
  const buffers: Uint8Array[] = [];
  for (const [i, chunk] of chunks.entries()) {
    const url =
      `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(lang)}` +
      `&total=${chunks.length}&idx=${i}&textlen=${chunk.length}&q=${encodeURIComponent(chunk)}`;
    const res = await req(url, {
      method: "GET",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
        Referer: "https://translate.google.com/",
      },
    });
    if (!res.ok) return classify(res.status, await res.text().catch(() => ""));
    buffers.push(new Uint8Array(await res.arrayBuffer()));
  }
  const total = buffers.reduce((a, b) => a + b.length, 0);
  if (!total) return { ok: false, status: 502, errorCode: "unavailable", message: "Áudio vazio" };
  const out = new Uint8Array(total);
  let off = 0;
  for (const b of buffers) {
    out.set(b, off);
    off += b.length;
  }
  return { ok: true, bytes: out, mime: "audio/mpeg" };
}

// ------------------------------ DEEPINFRA ------------------------------
async function deepinfraInference(
  key: string,
  model: string,
  body: Record<string, unknown>,
): Promise<MediaCallResult> {
  const res = await req(`https://api.deepinfra.com/v1/inference/${model}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  });
  return readBinaryOrJson(res, pickGeneric);
}

async function openaiImages(
  key: string,
  baseUrl: string,
  model: string,
  input: MediaInput,
): Promise<MediaCallResult> {
  const res = await req(`${baseUrl.replace(/\/$/, "")}/images/generations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      prompt: input.prompt,
      n: 1,
      size: `${input.width ?? 1024}x${input.height ?? 1024}`,
      ...(model === "openai/gpt-image-2.5-sunburst" ? { quality: "high" } : {}),
    }),
  });
  return readBinaryOrJson(res, (json) => {
    const d = json?.data?.[0];
    if (d?.b64_json) return { data: d.b64_json, mime: "image/png" };
    if (d?.url) return { url: d.url, mime: "image/png" };
    return pickGeneric(json);
  });
}

async function openaiSpeech(
  key: string,
  baseUrl: string,
  model: string,
  input: MediaInput,
): Promise<MediaCallResult> {
  const res = await req(`${baseUrl.replace(/\/$/, "")}/audio/speech`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      input: input.text,
      voice: input.voice || "af_bella",
      response_format: "mp3",
    }),
  });
  return readBinaryOrJson(res, pickGeneric);
}

/** Executa a chamada de mídia no provedor correspondente. */
export async function callMedia(
  row: ProviderRow,
  m: MediaModel,
  input: MediaInput,
): Promise<MediaCallResult> {
  const base = row.base_url?.replace(/\/$/, "") || "";

  // Provedores abertos (sem chave): tentados primeiro, nunca exigem segredo.
  try {
    if (m.provider === "pollinations" && m.kind === "image")
      return await pollinationsImage(m.model, input);
    if (m.provider === "gtts" && m.kind === "tts") return await gttsSpeak(input);
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    return {
      ok: false,
      status: msg === "timeout" ? 408 : 0,
      errorCode: msg === "timeout" ? "timeout" : "unavailable",
      message: msg,
    };
  }

  const key = process.env[row.secret_name];
  if (!key)
    return { ok: false, status: 0, errorCode: "auth", message: `Segredo ${row.secret_name} ausente` };

  try {
    if (m.provider === "lovable-ai" && m.kind === "image") {
      return await openaiImages(key, base || "https://ai.gateway.lovable.dev/v1", m.model, input);
    }
    if (m.provider === "cloudflare") {
      if (m.kind === "image")
        return await cloudflareRun(key, m.model, {
          prompt: input.prompt,
          width: input.width ?? 1024,
          height: input.height ?? 1024,
        });
      if (m.kind === "video")
        return await cloudflareRun(key, m.model, {
          prompt: input.prompt,
          num_frames: Math.min(200, (input.seconds ?? 5) * 24),
        });
      if (m.kind === "tts")
        return await cloudflareRun(key, m.model, {
          prompt: input.text,
          lang: (input.language ?? "pt").slice(0, 2),
        });
      return { ok: false, status: 400, errorCode: "bad_request", message: "Clone não suportado" };
    }

    if (m.provider === "gemini") {
      if (m.kind === "image")
        return await geminiGenerate(key, base, m.model, {
          contents: [{ role: "user", parts: [{ text: input.prompt ?? "" }] }],
          generationConfig: { responseModalities: ["IMAGE", "TEXT"] },
        });
      if (m.kind === "tts")
        return await geminiGenerate(key, base, m.model, {
          contents: [{ role: "user", parts: [{ text: input.text ?? "" }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: input.voice || "Kore" } },
            },
          },
        });
      return {
        ok: false,
        status: 400,
        errorCode: "bad_request",
        message: "Modalidade não suportada neste provedor",
      };
    }

    if (m.provider === "deepinfra") {
      if (m.kind === "image") return await openaiImages(key, base || "https://api.deepinfra.com/v1/openai", m.model, input);
      if (m.kind === "tts") {
        if (m.model.includes("Kokoro"))
          return await openaiSpeech(key, base || "https://api.deepinfra.com/v1/openai", m.model, input);
        return await deepinfraInference(key, m.model, { text: input.text });
      }
      if (m.kind === "video")
        return await deepinfraInference(key, m.model, {
          prompt: input.prompt,
          num_frames: Math.min(129, (input.seconds ?? 5) * 24),
        });
      if (m.kind === "voice_clone") {
        if (!input.sampleUrl)
          return {
            ok: false,
            status: 400,
            errorCode: "bad_request",
            message: "Amostra de voz obrigatória",
          };
        const body = m.model.includes("XTTS")
          ? { text: input.text, speaker_wav: input.sampleUrl, language: (input.language ?? "pt").slice(0, 2) }
          : { text: input.text, audio_prompt: input.sampleUrl };
        return await deepinfraInference(key, m.model, body);
      }
    }

    // Fallback OpenAI-compatível para provedores futuros
    if (m.kind === "image") return await openaiImages(key, base, m.model, input);
    if (m.kind === "tts" || m.kind === "voice_clone")
      return await openaiSpeech(key, base, m.model, input);
    return {
      ok: false,
      status: 400,
      errorCode: "bad_request",
      message: `Provedor ${m.provider} sem adaptador de ${m.kind}`,
    };
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (msg === "timeout")
      return { ok: false, status: 408, errorCode: "timeout", message: "Timeout da geração" };
    return { ok: false, status: 0, errorCode: "unavailable", message: msg };
  }
}
