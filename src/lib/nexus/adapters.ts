// Provider adapters. Each adapter maps an OpenAI-compatible chat completion
// request to the upstream provider, and normalizes the response back to OpenAI shape.
// All adapters are server-only.

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
export type ChatRequest = {
  model?: string;
  messages: ChatMessage[];
  temperature?: number;
  max_tokens?: number;
  stream?: boolean;
};

export type AdapterResult = {
  ok: true;
  text: string;
  model: string;
  raw: any;
  estTokens: number;
} | {
  ok: false;
  status: number;
  errorCode: "auth" | "no_credit" | "rate_limit" | "timeout" | "unavailable" | "bad_request" | "unknown";
  message: string;
};

const DEFAULT_TIMEOUT_MS = 30_000;

async function withTimeout<T>(p: Promise<T>, ms = DEFAULT_TIMEOUT_MS): Promise<T> {
  return await Promise.race([
    p,
    new Promise<T>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms)),
  ]);
}

function classify(status: number, body: string): AdapterResult & { ok: false } {
  const lower = body.toLowerCase();
  let code: (AdapterResult & { ok: false })["errorCode"] = "unknown";
  if (status === 401 || status === 403) code = "auth";
  else if (status === 402 || lower.includes("insufficient") || lower.includes("quota exceeded") || lower.includes("no credit") || lower.includes("billing")) code = "no_credit";
  else if (status === 429) code = "rate_limit";
  else if (status === 408 || lower.includes("timeout")) code = "timeout";
  else if (status >= 500 || lower.includes("unavailable")) code = "unavailable";
  else if (status === 400 || status === 422) code = "bad_request";
  return { ok: false, status, errorCode: code, message: body.slice(0, 500) };
}

function estimateTokens(req: ChatRequest, response: string): number {
  const inp = req.messages.map((m) => m.content || "").join(" ").length;
  return Math.ceil((inp + response.length) / 4);
}

async function openAiCompatible(opts: {
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
  req: ChatRequest;
  extraHeaders?: Record<string, string>;
  pathOverride?: string;
}): Promise<AdapterResult> {
  const model = opts.req.model || opts.defaultModel;
  const url = `${opts.baseUrl}${opts.pathOverride ?? "/chat/completions"}`;
  try {
    const res = await withTimeout(fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${opts.apiKey}`,
        ...(opts.extraHeaders || {}),
      },
      body: JSON.stringify({
        model,
        messages: opts.req.messages,
        temperature: opts.req.temperature,
        max_tokens: opts.req.max_tokens,
        stream: false,
      }),
    }));
    const text = await res.text();
    if (!res.ok) return classify(res.status, text);
    const json = JSON.parse(text);
    const out = json?.choices?.[0]?.message?.content ?? "";
    return { ok: true, text: out, model, raw: json, estTokens: json?.usage?.total_tokens ?? estimateTokens(opts.req, out) };
  } catch (e: any) {
    const msg = String(e?.message || e);
    if (msg === "timeout") return { ok: false, status: 408, errorCode: "timeout", message: "Timeout" };
    return { ok: false, status: 0, errorCode: "unavailable", message: msg };
  }
}

// ---- GEMINI (Google AI Studio) ----
async function gemini(req: ChatRequest, apiKey: string, baseUrl: string, defaultModel: string): Promise<AdapterResult> {
  const model = req.model || defaultModel;
  const system = req.messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
  const contents = req.messages.filter((m) => m.role !== "system").map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
  const url = `${baseUrl}/models/${model}:generateContent?key=${apiKey}`;
  try {
    const res = await withTimeout(fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents,
        systemInstruction: system ? { parts: [{ text: system }] } : undefined,
        generationConfig: {
          temperature: req.temperature,
          maxOutputTokens: req.max_tokens,
        },
      }),
    }));
    const text = await res.text();
    if (!res.ok) return classify(res.status, text);
    const json = JSON.parse(text);
    const out = json?.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join("") ?? "";
    return { ok: true, text: out, model, raw: json, estTokens: estimateTokens(req, out) };
  } catch (e: any) {
    const msg = String(e?.message || e);
    if (msg === "timeout") return { ok: false, status: 408, errorCode: "timeout", message: "Timeout" };
    return { ok: false, status: 0, errorCode: "unavailable", message: msg };
  }
}

// ---- CLOUDFLARE WORKERS AI ----
async function cloudflare(req: ChatRequest, apiToken: string, defaultModel: string): Promise<AdapterResult> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!accountId) return { ok: false, status: 0, errorCode: "auth", message: "CLOUDFLARE_ACCOUNT_ID not set" };
  const model = req.model || defaultModel;
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`;
  try {
    const res = await withTimeout(fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiToken}` },
      body: JSON.stringify({ messages: req.messages, temperature: req.temperature, max_tokens: req.max_tokens }),
    }));
    const text = await res.text();
    if (!res.ok) return classify(res.status, text);
    const json = JSON.parse(text);
    const out = json?.result?.response ?? "";
    return { ok: true, text: out, model, raw: json, estTokens: estimateTokens(req, out) };
  } catch (e: any) {
    const msg = String(e?.message || e);
    if (msg === "timeout") return { ok: false, status: 408, errorCode: "timeout", message: "Timeout" };
    return { ok: false, status: 0, errorCode: "unavailable", message: msg };
  }
}

export interface ProviderRow {
  slug: string;
  base_url: string;
  default_model: string | null;
  secret_name: string;
}

export function getProviderSecret(secret_name: string): string | undefined {
  return process.env[secret_name];
}

export async function callProvider(p: ProviderRow, req: ChatRequest): Promise<AdapterResult> {
  const key = getProviderSecret(p.secret_name);
  if (!key) return { ok: false, status: 0, errorCode: "auth", message: `Missing ${p.secret_name}` };
  const model = req.model || p.default_model || "";

  switch (p.slug) {
    case "openrouter":
      return openAiCompatible({
        baseUrl: p.base_url, apiKey: key, defaultModel: p.default_model || "", req,
        extraHeaders: { "HTTP-Referer": "https://nexus-ia.lovable.app", "X-Title": "Nexus IA" },
      });
    case "groq":
    case "cerebras":
    case "mistral":
    case "deepinfra":
    case "sambanova":
    case "nvidia":
    case "fireworks":
    case "novita":
    case "cohere":
      return openAiCompatible({ baseUrl: p.base_url, apiKey: key, defaultModel: p.default_model || "", req });
    case "github":
      return openAiCompatible({ baseUrl: p.base_url, apiKey: key, defaultModel: p.default_model || "", req });
    case "gemini":
      return gemini({ ...req, model }, key, p.base_url, p.default_model || "gemini-2.0-flash");
    case "cloudflare":
      return cloudflare(req, key, p.default_model || "@cf/meta/llama-3.1-8b-instruct");
    default:
      return openAiCompatible({ baseUrl: p.base_url, apiKey: key, defaultModel: p.default_model || "", req });
  }
}

// Simple ping request used to validate keys
export async function pingProvider(p: ProviderRow): Promise<AdapterResult> {
  return callProvider(p, {
    messages: [
      { role: "system", content: "Você é um teste de conectividade." },
      { role: "user", content: "Responda apenas: OK" },
    ],
    max_tokens: 8,
    temperature: 0,
  });
}
