// Mídia pelo Puter (mesma conta conectada na aba "Time do Puter"): imagem, vídeo e narração.
// Usa o mesmo caminho do puter.js: POST https://api.puter.com/drivers/call (verificado no pacote 2.6.5).
// É uma opção a mais na fila de mídia: se falhar ou a cota acabar, a fila segue para o próximo.
export type PuterMediaResult =
  | { ok: true; bytes: Uint8Array; mime: string }
  | { ok: false; status: number; errorCode: "no_credit" | "auth" | "unavailable" | "bad_request" | "timeout"; message: string };

export function puterToken(): string | null {
  return process.env.PUTER_API_KEY || (globalThis as any).__nexusPuterToken || null;
}

export async function puterDriver(
  iface: "puter-image-generation" | "puter-video-generation" | "puter-tts",
  driver: string,
  method: string,
  args: Record<string, unknown>,
  timeoutMs = 180_000,
): Promise<PuterMediaResult> {
  const token = puterToken();
  if (!token) return { ok: false, status: 0, errorCode: "auth", message: "Conta do Puter não conectada" };
  let r: Response;
  try {
    r = await fetch("https://api.puter.com/drivers/call", {
      method: "POST",
      headers: { "Content-Type": "text/plain;actually=json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ interface: iface, driver, test_mode: false, method, args, auth_token: token }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    return { ok: false, status: 0, errorCode: /timeout|abort/i.test(msg) ? "timeout" : "unavailable", message: msg };
  }
  const ct = (r.headers.get("content-type") ?? "").split(";")[0]!.trim();
  if (r.ok && !ct.includes("json") && !ct.startsWith("text/")) {
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes.length > 500) return { ok: true, bytes, mime: ct && ct !== "application/octet-stream" ? ct : sniff(bytes) };
  }
  const body = await r.text().catch(() => "");
  let j: any = null;
  try {
    j = JSON.parse(body);
  } catch {
    j = null;
  }
  // às vezes vem JSON com a mídia em data URL ou link
  const found = j?.result ?? j;
  const url = typeof found === "string" ? found : (found?.url ?? found?.data ?? null);
  if (r.ok && typeof url === "string") {
    const m = /^data:([^;]+);base64,(.+)$/s.exec(url);
    if (m) return { ok: true, mime: m[1]!, bytes: Uint8Array.from(atob(m[2]!), (c) => c.charCodeAt(0)) };
    if (/^https:\/\//.test(url)) {
      const d = await fetch(url);
      if (d.ok) return { ok: true, mime: d.headers.get("content-type") ?? "application/octet-stream", bytes: new Uint8Array(await d.arrayBuffer()) };
    }
  }
  const msg = String(j?.error?.message ?? j?.message ?? body).slice(0, 300);
  const code = String(j?.error?.code ?? j?.code ?? "");
  if (r.status === 402 || /insufficient_funds|insufficient|credit/i.test(`${code} ${msg}`))
    return { ok: false, status: 402, errorCode: "no_credit", message: "Cota do Puter acabou neste mês" };
  if (r.status === 401 || r.status === 403) return { ok: false, status: r.status, errorCode: "auth", message: "Login do Puter expirou: conecte de novo" };
  return { ok: false, status: r.status || 0, errorCode: r.status >= 400 && r.status < 500 ? "bad_request" : "unavailable", message: msg || `Puter ${r.status}` };
}

function sniff(b: Uint8Array) {
  if (b[0] === 0x89 && b[1] === 0x50) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57) return "image/webp";
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) return "audio/mpeg";
  if (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0) return "audio/mpeg";
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return "video/mp4";
  return "application/octet-stream";
}

export const puterImage = (prompt: string, model?: string) =>
  puterDriver("puter-image-generation", "ai-image", "generate", { prompt: prompt.slice(0, 4000), ...(model ? { model } : {}) });

export const puterVideo = (prompt: string, seconds?: number, model?: string) =>
  puterDriver("puter-video-generation", "ai-video", "generate", { prompt: prompt.slice(0, 2000), ...(seconds ? { seconds } : {}), ...(model ? { model } : {}) }, 600_000);

export const puterSpeech = (text: string, language?: string, voice?: string) =>
  puterDriver("puter-tts", "ai-tts", "synthesize", { text: text.slice(0, 3000), ...(language ? { language: language.length === 2 ? `${language}-${language === "pt" ? "BR" : language.toUpperCase()}` : language } : {}), ...(voice ? { voice } : {}) });

/** Visão (entender imagem) pelo Gemini do Puter. Devolve o texto. */
export async function puterVision(prompt: string, images: { bytes: Uint8Array; mime: string }[], model: string, maxTokens = 800) {
  const token = puterToken();
  if (!token) throw new Error("puter_unavailable");
  const b64 = (u: Uint8Array) => {
    let s = "";
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const r = await puterChat(
    token,
    {
      model,
      max_tokens: maxTokens,
      vision: true,
      messages: [{ role: "user", content: [{ type: "text", text: prompt }, ...images.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mime};base64,${b64(i.bytes)}` } }))] }],
    },
    90_000,
  );
  if (!r.ok) throw new Error(`puter_${r.status}: ${r.message}`);
  return r.text;
}

// ---------- conversa (mesmo caminho do puter.js; o endpoint OpenAI do Puter só aceita sessão de usuário) ----------
export type PuterChatResult =
  | { ok: true; text: string; model: string; usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number }; raw: any }
  | { ok: false; status: number; errorCode: "no_credit" | "auth" | "unavailable" | "bad_request" | "timeout" | "rate_limit"; message: string };

function contentText(c: any): string {
  if (typeof c === "string") return c;
  if (Array.isArray(c)) return c.map((b) => (typeof b === "string" ? b : (b?.text ?? ""))).join("");
  return "";
}

export async function puterChat(
  token: string,
  r: { messages: any[]; model?: string; temperature?: number; max_tokens?: number; vision?: boolean },
  timeoutMs = 180_000,
): Promise<PuterChatResult> {
  let res: Response;
  try {
    res = await fetch("https://api.puter.com/drivers/call", {
      method: "POST",
      headers: { "Content-Type": "text/plain;actually=json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        interface: "puter-chat-completion",
        driver: "ai-chat",
        test_mode: false,
        method: "complete",
        args: {
          messages: r.messages,
          ...(r.model ? { model: r.model } : {}),
          ...(r.temperature !== undefined ? { temperature: r.temperature } : {}),
          ...(r.max_tokens ? { max_tokens: r.max_tokens } : {}),
          ...(r.vision ? { vision: true } : {}),
          normalize: true,
        },
        auth_token: token,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    return { ok: false, status: 0, errorCode: /timeout|abort/i.test(msg) ? "timeout" : "unavailable", message: msg };
  }
  const body = await res.text();
  let j: any = null;
  try {
    j = JSON.parse(body);
  } catch {
    j = null;
  }
  const err = j?.success === false ? j.error ?? j : !res.ok ? (j?.error ?? j ?? { message: body }) : null;
  if (err) {
    const msg = String(err?.message ?? body).slice(0, 300);
    const code = String(err?.code ?? "");
    if (res.status === 402 || /insufficient|funds|credit|quota/i.test(`${code} ${msg}`)) return { ok: false, status: 402, errorCode: "no_credit", message: msg };
    if (res.status === 401 || res.status === 403 || /auth|session|token/i.test(code)) return { ok: false, status: res.status || 401, errorCode: "auth", message: msg };
    if (res.status === 429) return { ok: false, status: 429, errorCode: "rate_limit", message: msg };
    return { ok: false, status: res.status || 0, errorCode: res.status >= 400 && res.status < 500 ? "bad_request" : "unavailable", message: msg };
  }
  const result = j?.result ?? j;
  const text = contentText(result?.message?.content ?? result?.choices?.[0]?.message?.content ?? result?.content ?? result?.text);
  if (!text.trim()) return { ok: false, status: 502, errorCode: "unavailable", message: "Puter respondeu vazio" };
  const u = result?.usage ?? {};
  const prompt = Number(u.prompt_tokens ?? u.input_tokens ?? 0);
  const completion = Number(u.completion_tokens ?? u.output_tokens ?? 0);
  return {
    ok: true,
    text,
    model: String(result?.model ?? r.model ?? "puter"),
    usage: { prompt_tokens: prompt, completion_tokens: completion, total_tokens: prompt + completion },
    raw: j,
  };
}

/** Catálogo de modelos do Puter (mesmo endereço do puter.ai.listModels). */
export async function puterModelIds(token: string): Promise<string[]> {
  try {
    const r = await fetch("https://api.puter.com/puterai/chat/models/details", { headers: { Authorization: `Bearer ${token}` } });
    if (r.ok) {
      const j: any = await r.json();
      const list = Array.isArray(j?.models) ? j.models : [];
      const ids = list.map((m: any) => String(m?.puterId ?? m?.id ?? "")).filter(Boolean);
      if (ids.length) return ids;
    }
  } catch {
    /* tenta o caminho antigo */
  }
  try {
    const r = await fetch("https://api.puter.com/drivers/call", {
      method: "POST",
      headers: { "Content-Type": "text/plain;actually=json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ interface: "puter-chat-completion", driver: "ai-chat", method: "models", args: {}, auth_token: token }),
    });
    const j: any = await r.json();
    const list = Array.isArray(j?.result) ? j.result : [];
    return list.map((m: any) => String(m?.puterId ?? m?.id ?? m)).filter(Boolean);
  } catch {
    return [];
  }
}
