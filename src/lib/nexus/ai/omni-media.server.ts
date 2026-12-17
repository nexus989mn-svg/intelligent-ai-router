// Mídia pelo OmniRoute (API compatível com OpenAI): imagem, narração e transcrição.
// Só é usado quando o admin escolhe um modelo GRATUITO do OmniRoute em IA → Especialidades.
import { omniConfig } from "./omniroute";

type Out =
  { ok: true; bytes: Uint8Array; mime: string; model: string } | { ok: false; error: string };

function cfgOrError(): { base: string; key: string } | { error: string } {
  const c = omniConfig();
  if (!c.configured || !c.baseUrl)
    return { error: `OmniRoute não configurado (${c.missing.join(", ") || "localhost"})` };
  return { base: c.baseUrl, key: String(process.env.NEXUS_AI_API_KEY) };
}

function b64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function errText(r: Response) {
  const t = await r.text().catch(() => "");
  return `OmniRoute HTTP ${r.status}: ${t.slice(0, 200)}`;
}

/** POST /v1/images/generations */
export async function omniImage(model: string, prompt: string, size = "1024x1024"): Promise<Out> {
  const c = cfgOrError();
  if ("error" in c) return { ok: false, error: c.error };
  const r = await fetch(`${c.base}/images/generations`, {
    method: "POST",
    headers: { Authorization: `Bearer ${c.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      prompt: prompt.slice(0, 3000),
      size,
      n: 1,
      response_format: "b64_json",
    }),
  });
  if (!r.ok) return { ok: false, error: await errText(r) };
  const j: any = await r.json().catch(() => null);
  const item = j?.data?.[0];
  if (item?.b64_json)
    return { ok: true, bytes: b64(item.b64_json), mime: "image/png", model: `omniroute/${model}` };
  if (item?.url) {
    const img = await fetch(item.url);
    if (!img.ok) return { ok: false, error: `download da imagem falhou (${img.status})` };
    return {
      ok: true,
      bytes: new Uint8Array(await img.arrayBuffer()),
      mime: img.headers.get("content-type") || "image/png",
      model: `omniroute/${model}`,
    };
  }
  return { ok: false, error: "OmniRoute não devolveu imagem" };
}

/** POST /v1/audio/speech */
export async function omniSpeech(model: string, text: string, voice = "alloy"): Promise<Out> {
  const c = cfgOrError();
  if ("error" in c) return { ok: false, error: c.error };
  const r = await fetch(`${c.base}/audio/speech`, {
    method: "POST",
    headers: { Authorization: `Bearer ${c.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, input: text.slice(0, 4000), voice, response_format: "mp3" }),
  });
  if (!r.ok) return { ok: false, error: await errText(r) };
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length < 1000) return { ok: false, error: "áudio vazio" };
  return {
    ok: true,
    bytes,
    mime: r.headers.get("content-type") || "audio/mpeg",
    model: `omniroute/${model}`,
  };
}

/** Destino de transcrição: Groq (padrão) ou OmniRoute, conforme IA → Especialidades → Transcrição. */
export function omniSttEndpoint() {
  const c = cfgOrError();
  if ("error" in c) return null;
  return { url: `${c.base}/audio/transcriptions`, key: c.key };
}
