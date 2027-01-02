// Media Queue — chamadas reais aos provedores para imagem, vídeo, TTS e clone de voz.
// Server-only. Não altera os adapters de chat existentes.
import type { ProviderRow } from "../adapters";
import type { MediaModel } from "./catalog";
import { GPU_PROVIDERS } from "./catalog";

export type MediaErrorCode =
  "auth" | "no_credit" | "rate_limit" | "timeout" | "unavailable" | "bad_request" | "unknown";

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
  resolution?: "360p" | "720p" | "1080p" | "4k";
  aspectRatio?: "16:9" | "9:16";
  /** referências visuais reais, em data URL ou URL HTTPS, para geração guiada */
  referenceImages?: string[];
  /** qualidade mínima do catálogo, usada por fluxos profissionais */
  minQuality?: number;
  /** prioriza qualidade em vez da posição circular dentro dos candidatos aptos */
  preferQuality?: boolean;
  /** força do IP-Adapter/referência de personagem (0–1). */
  referenceScale?: number;
  /** prompt negativo (o que NÃO queremos na imagem/vídeo). */
  negativePrompt?: string;
  /** semente fixa (cenas combinam entre si). */
  seed?: number;
  /** vídeo: suavizar movimento (interpolar p/ 24fps). */
  smooth?: boolean;
  /** vídeo: dobrar a resolução. */
  upscale?: boolean;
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
  body: Record<string, unknown> | FormData,
): Promise<MediaCallResult> {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!account)
    return { ok: false, status: 0, errorCode: "auth", message: "CLOUDFLARE_ACCOUNT_ID ausente" };
  const multipart = body instanceof FormData;
  const res = await req(
    `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`,
    {
      method: "POST",
      // FormData define sozinho o Content-Type com o boundary.
      headers: multipart
        ? { Authorization: `Bearer ${key}` }
        : { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: multipart ? body : JSON.stringify(body),
    },
  );
  return readBinaryOrJson(res, (json) => {
    if (json?.success === false) return null;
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
async function pollinationsImage(
  model: string,
  input: MediaInput,
  apiKey?: string,
): Promise<MediaCallResult> {
  const prompt = encodeURIComponent((input.prompt ?? "").slice(0, 1500));
  const params = new URLSearchParams({
    model,
    width: String(input.width ?? 1024),
    height: String(input.height ?? 1024),
    nologo: "true",
    seed: String(Math.floor(Math.random() * 1_000_000)),
  });
  // Com a chave cadastrada na aba Provedores, usa a API autenticada (sem marca d'água).
  const res = apiKey
    ? await req(`https://gen.pollinations.ai/image/${prompt}?${params}`, {
        method: "GET",
        headers: { Accept: "image/*", Authorization: `Bearer ${apiKey}` },
      })
    : await req(`https://image.pollinations.ai/prompt/${prompt}?${params}`, {
        method: "GET",
        headers: { Accept: "image/*" },
      });
  if (!res.ok) return classify(res.status, await res.text().catch(() => ""));
  const mime = res.headers.get("content-type") || "";
  if (!mime.startsWith("image/")) {
    return {
      ok: false,
      status: 502,
      errorCode: "unavailable",
      message: "O provedor não devolveu uma imagem válida",
    };
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length < 40_000)
    return {
      ok: false,
      status: 502,
      errorCode: "unavailable",
      message: "Imagem vazia ou de qualidade insuficiente",
    };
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
  const references = (input.referenceImages ?? [])
    .filter((value) => value.startsWith("data:image/") || value.startsWith("https://"))
    .slice(0, 6);
  if (references.length) {
    const form = new FormData();
    form.set("model", model);
    form.set("prompt", input.prompt ?? "");
    form.set("n", "1");
    form.set("size", `${input.width ?? 1024}x${input.height ?? 1024}`);
    if (model === "openai/gpt-image-2.5-sunburst") {
      form.set("quality", "max");
      form.set("output_format", "png");
    }
    for (const [index, reference] of references.entries()) {
      let mime = "image/png";
      let bytes: Uint8Array;
      const match = /^data:([^;]+);base64,(.+)$/s.exec(reference);
      if (match) {
        mime = match[1];
        bytes = b64ToBytes(match[2]);
      } else {
        const downloaded = await req(reference, { headers: { Accept: "image/*" } });
        mime = downloaded.headers.get("content-type") || "";
        if (!downloaded.ok || !mime.startsWith("image/")) continue;
        bytes = new Uint8Array(await downloaded.arrayBuffer());
      }
      if (bytes.length < 12_000) continue;
      const copy = new Uint8Array(bytes.length);
      copy.set(bytes);
      form.append("image[]", new Blob([copy.buffer], { type: mime }), `reference-${index + 1}.png`);
    }
    const edited = await fetch(`${baseUrl.replace(/\/$/, "")}/images/edits`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: form,
    });
    return readBinaryOrJson(edited, (json) => {
      const item = json?.data?.[0];
      if (item?.b64_json) return { data: item.b64_json, mime: "image/png" };
      if (item?.url) return { url: item.url, mime: "image/png" };
      return pickGeneric(json);
    });
  }
  const res = await fetch(`${baseUrl.replace(/\/$/, "")}/images/generations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      prompt: input.prompt,
      n: 1,
      size: `${input.width ?? 1024}x${input.height ?? 1024}`,
      ...(model === "openai/gpt-image-2.5-sunburst"
        ? { quality: "max", output_format: "png" }
        : {}),
    }),
  });
  return readBinaryOrJson(res, (json) => {
    const d = json?.data?.[0];
    if (d?.b64_json) return { data: d.b64_json, mime: "image/png" };
    if (d?.url) return { url: d.url, mime: "image/png" };
    return pickGeneric(json);
  });
}

async function lovableVideo(key: string, input: MediaInput): Promise<MediaCallResult> {
  const resolution = input.resolution ?? "720p";
  const duration = `${Math.min(10, Math.max(3, input.seconds ?? 5))}s`;
  const aspectRatio =
    input.aspectRatio ?? ((input.height ?? 0) > (input.width ?? 0) ? "9:16" : "16:9");
  const create = await fetch("https://ai.gateway.lovable.dev/v1/videos", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: "google/gemini-omni-1.1-flash",
      input: input.prompt,
      response_format: { type: "video", resolution, duration, aspect_ratio: aspectRatio },
    }),
  });
  if (!create.ok) return classify(create.status, await create.text().catch(() => ""));
  const created = (await create.json().catch(() => null)) as any;
  if (!created?.id)
    return {
      ok: false,
      status: 502,
      errorCode: "unavailable",
      message: "Job de vídeo sem identificador",
    };
  let job = created;
  while (job.status === "queued" || job.status === "in_progress") {
    await new Promise((resolve) => setTimeout(resolve, 7000));
    const poll = await req(
      `https://ai.gateway.lovable.dev/v1/videos/${encodeURIComponent(job.id)}`,
      { headers: { Authorization: `Bearer ${key}` } },
    );
    if (!poll.ok) return classify(poll.status, await poll.text().catch(() => ""));
    job = await poll.json().catch(() => null);
  }
  if (job?.status !== "completed")
    return {
      ok: false,
      status: 502,
      errorCode: "unavailable",
      message: job?.error?.message ?? "Geração de vídeo falhou",
    };
  const content = await req(
    `https://ai.gateway.lovable.dev/v1/videos/${encodeURIComponent(job.id)}/content`,
    { headers: { Authorization: `Bearer ${key}` } },
  );
  if (!content.ok) return classify(content.status, await content.text().catch(() => ""));
  const bytes = new Uint8Array(await content.arrayBuffer());
  if (bytes.length < 50_000)
    return {
      ok: false,
      status: 502,
      errorCode: "unavailable",
      message: "Vídeo gerado vazio ou inválido",
    };
  return { ok: true, bytes, mime: content.headers.get("content-type") || "video/mp4" };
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

// ------------------------------ KAGGLE (sua GPU) ------------------------------
/** Raiz da URL do Kaggle (remove /v1 e barra final), pra montar /v1/... e /voice. */
function kaggleRoot(base: string): string {
  return base.replace(/\/+$/, "").replace(/\/v1$/, "");
}

/** Pega a 1ª referência visual (data URL ou URL HTTPS) e devolve em base64 puro (sem prefixo). */
async function firstRefB64(input: MediaInput): Promise<string | null> {
  const ref = (input.referenceImages ?? []).find(
    (v) => v.startsWith("data:image/") || v.startsWith("https://"),
  );
  if (!ref) return null;
  const m = /^data:[^;]+;base64,(.+)$/s.exec(ref);
  if (m) return m[1];
  const dl = await req(ref, { headers: { Accept: "image/*" } });
  if (!dl.ok) return null;
  const bytes = new Uint8Array(await dl.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

/** Imagem na GPU do Kaggle (notebook 1: SDXL/RealVisXL/FLUX). Com referência usa IP-Adapter (copia o personagem). */
async function kaggleImage(root: string, model: string, input: MediaInput): Promise<MediaCallResult> {
  const refB64 = await firstRefB64(input);
  // A 1ª geração (baixa IP-Adapter/modelo) é lenta na T4: dá mais tempo antes de desistir.
  const res = await Promise.race([
    fetch(`${root}/v1/images/generations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: input.prompt ?? "",
        model,
        size: `${input.width ?? 1024}x${input.height ?? 1024}`,
        ...(refB64 ? { reference_image_b64: refB64, reference_scale: input.referenceScale ?? 0.65 } : {}),
        ...(input.negativePrompt ? { negative_prompt: input.negativePrompt } : {}),
        ...(input.seed != null ? { seed: input.seed } : {}),
      }),
    }),
    new Promise<Response>((_, rej) => setTimeout(() => rej(new Error("timeout")), 290_000)),
  ]);
  return readBinaryOrJson(res, (json) => {
    const d = json?.data?.[0];
    if (d?.b64_json) return { data: d.b64_json, mime: "image/png" };
    if (d?.url) return { url: d.url, mime: "image/png" };
    return pickGeneric(json);
  });
}

/** Vídeo na GPU do Kaggle (notebook 2: LTX-Video / CogVideoX). Com referência usa image-to-video. */
async function kaggleVideo(root: string, model: string, input: MediaInput): Promise<MediaCallResult> {
  const refB64 = await firstRefB64(input);
  // Vídeo é lento na T4: dá mais tempo que o padrão antes de desistir.
  const res = await Promise.race([
    fetch(`${root}/video`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: input.prompt ?? "",
        model,
        seconds: Math.max(2, Math.min(6, input.seconds ?? 4)),
        ...(refB64 ? { reference_image_b64: refB64 } : {}),
        ...(input.negativePrompt ? { negative_prompt: input.negativePrompt } : {}),
        ...(input.seed != null ? { seed: input.seed } : {}),
        ...(input.smooth != null ? { smooth: input.smooth } : {}),
        ...(input.upscale != null ? { upscale: input.upscale } : {}),
      }),
    }),
    new Promise<Response>((_, rej) => setTimeout(() => rej(new Error("timeout")), 290_000)),
  ]);
  return readBinaryOrJson(res, pickGeneric);
}

/** Clonagem de voz na GPU grátis (CosyVoice2 ou XTTS): baixa a amostra, manda em base64.
 *  engine = "cosyvoice" (clone zero-shot) | "xtts" (voz PT). O notebook escolhe pelo campo. */
async function kaggleVoice(root: string, engine: string, input: MediaInput): Promise<MediaCallResult> {
  if (!input.sampleUrl)
    return { ok: false, status: 400, errorCode: "bad_request", message: "Amostra de voz obrigatória" };
  const dl = await req(input.sampleUrl, { method: "GET" });
  if (!dl.ok) return classify(dl.status, await dl.text().catch(() => ""));
  const bytes = new Uint8Array(await dl.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const b64 = btoa(bin);
  const res = await req(`${root}/voice`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: input.text ?? "",
      reference_audio_b64: b64,
      reference_text: "",
      engine: engine || "cosyvoice",
      language: (input.language ?? "pt").slice(0, 2),
    }),
  });
  return readBinaryOrJson(res, pickGeneric);
}

/** Executa a chamada de mídia no provedor correspondente. */
/** Modelos não pagos do Pollinations servidos pelo endpoint OpenAI-compatível (aceitam referências). */
const POLLINATIONS_EDIT_MODELS = new Set(["gpt-image-2", "kontext"]);

export async function callMedia(
  row: ProviderRow,
  m: MediaModel,
  input: MediaInput,
): Promise<MediaCallResult> {
  const base = row.base_url?.replace(/\/$/, "") || "";

  // Provedores abertos (sem chave): tentados primeiro, nunca exigem segredo.
  try {
    const pollKey = (row as ProviderRow & { apiKey?: string }).apiKey;
    if (
      m.provider === "pollinations" &&
      m.kind === "image" &&
      POLLINATIONS_EDIT_MODELS.has(m.model)
    ) {
      if (!pollKey)
        return {
          ok: false,
          status: 0,
          errorCode: "auth",
          message: "Chave do Pollinations ausente na aba Provedores",
        };
      return await openaiImages(pollKey, "https://gen.pollinations.ai/v1", m.model, input);
    }
    if (m.provider === "pollinations" && m.kind === "image")
      return await pollinationsImage(
        m.model,
        input,
        (row as ProviderRow & { apiKey?: string }).apiKey,
      );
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

  if (m.provider === "puter") {
    const P = await import("../puter-media.server");
    const model = m.model === "auto" ? undefined : m.model;
    if (m.kind === "image") return await P.puterImage(String(input.prompt ?? ""), model);
    if (m.kind === "video") return await P.puterVideo(String(input.prompt ?? ""), input.seconds, model);
    if (m.kind === "tts") return await P.puterSpeech(String(input.text ?? ""), input.language, input.voice);
    return { ok: false, status: 400, errorCode: "bad_request", message: "O Puter não clona voz" };
  }
  // GPU GRÁTIS (sua GPU, sem chave): kaggle/kaggle-hd + colab/lightning/saturn/paperspace.
  // Todas rodam o mesmo notebook (endpoints iguais). Só precisam da URL do túnel no base_url.
  if (GPU_PROVIDERS.has(m.provider)) {
    if (!base)
      return { ok: false, status: 0, errorCode: "bad_request", message: `URL ausente para ${m.provider} (base_url na aba Provedores)` };
    const root = kaggleRoot(base);
    try {
      if (m.kind === "image") return await kaggleImage(root, m.model, input);
      if (m.kind === "voice_clone" || m.kind === "tts") return await kaggleVoice(root, m.model, input);
      if (m.kind === "video") return await kaggleVideo(root, m.model, input);
      return { ok: false, status: 400, errorCode: "bad_request", message: `${m.provider} sem ${m.kind}` };
    } catch (e: any) {
      const msg = String(e?.message ?? e);
      return {
        ok: false,
        status: msg === "timeout" ? 408 : 0,
        errorCode: msg === "timeout" ? "timeout" : "unavailable",
        message: msg,
      };
    }
  }

  const key = (row as ProviderRow & { apiKey?: string }).apiKey || process.env[row.secret_name];
  if (!key)
    return {
      ok: false,
      status: 0,
      errorCode: "auth",
      message: `Segredo ${row.secret_name} ausente`,
    };

  try {
    if (m.provider === "lovable-ai" && m.kind === "image") {
      return await openaiImages(key, base || "https://ai.gateway.lovable.dev/v1", m.model, input);
    }
    if (m.provider === "lovable-ai" && m.kind === "video") return await lovableVideo(key, input);
    if (m.provider === "cloudflare") {
      if (m.kind === "image") {
        const prompt = String(input.prompt ?? "").slice(0, 2048);
        // FLUX.2 na Cloudflare só aceita multipart/form-data (mesmo só com o texto).
        if (/flux-2/.test(m.model)) {
          const form = new FormData();
          form.append("prompt", prompt);
          form.append("width", String(input.width ?? 1024));
          form.append("height", String(input.height ?? 1024));
          return await cloudflareRun(key, m.model, form);
        }
        // FLUX.1 schnell: só prompt e passos (largura/altura são recusadas).
        return await cloudflareRun(key, m.model, { prompt, steps: 4 });
      }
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
      if (m.kind === "image")
        return await openaiImages(
          key,
          base || "https://api.deepinfra.com/v1/openai",
          m.model,
          input,
        );
      if (m.kind === "tts") {
        if (m.model.includes("Kokoro"))
          return await openaiSpeech(
            key,
            base || "https://api.deepinfra.com/v1/openai",
            m.model,
            input,
          );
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
          ? {
              text: input.text,
              speaker_wav: input.sampleUrl,
              language: (input.language ?? "pt").slice(0, 2),
            }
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
