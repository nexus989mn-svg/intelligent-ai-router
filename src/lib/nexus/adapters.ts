// Provider adapters. Each adapter maps an OpenAI-compatible chat completion
// request to the upstream provider, and normalizes the response back to OpenAI shape.
// All adapters are server-only.

import { resolveOmniRow } from "./ai/omniroute";
import {
  hasToolContext,
  normalizeCompletion,
  type Tool,
  type ToolChoice,
  type ToolCall,
  type Usage,
} from "./tool-calling";
export type ChatMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
};
export type ChatRequest = {
  model?: string;
  messages: ChatMessage[];
  temperature?: number;
  max_tokens?: number;
  stream?: boolean;
  tools?: Tool[];
  tool_choice?: ToolChoice;
};

export type AdapterResult =
  | {
      ok: true;
      text: string;
      model: string;
      raw: any;
      estTokens: number;
      toolCalls?: ToolCall[];
      finishReason?: string;
      usage?: Usage;
    }
  | {
      ok: false;
      status: number;
      errorCode:
        | "auth"
        | "no_credit"
        | "rate_limit"
        | "timeout"
        | "unavailable"
        | "bad_request"
        | "tools_unsupported"
        | "unknown";
      message: string;
    };

const DEFAULT_TIMEOUT_MS = 30_000;

async function withTimeout<T>(p: Promise<T>, ms = DEFAULT_TIMEOUT_MS): Promise<T> {
  return await Promise.race([
    p,
    new Promise<T>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms)),
  ]);
}

export function classify(status: number, body: string): AdapterResult & { ok: false } {
  const lower = body.toLowerCase();
  let code: (AdapterResult & { ok: false })["errorCode"] = "unknown";
  if (status === 401 || status === 403) code = "auth";
  else if (
    status === 402 ||
    lower.includes("insufficient") ||
    lower.includes("quota exceeded") ||
    lower.includes("no credit") ||
    lower.includes("billing")
  )
    code = "no_credit";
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
    const res = await withTimeout(
      fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(opts.apiKey ? { Authorization: `Bearer ${opts.apiKey}` } : {}),
          ...(opts.extraHeaders || {}),
        },
        body: JSON.stringify({
          model,
          messages: opts.req.messages,
          temperature: opts.req.temperature,
          max_tokens: opts.req.max_tokens,
          stream: false,
          tools: opts.req.tools,
          tool_choice: opts.req.tool_choice,
        }),
      }),
    );
    const text = await res.text();
    if (!res.ok) return classify(res.status, text);
    const json = JSON.parse(text);
    let normalized;
    try {
      normalized = normalizeCompletion(json, opts.req);
    } catch {
      return {
        ok: false,
        status: 422,
        errorCode: "tools_unsupported",
        message: "Provider returned invalid or missing tool calls",
      };
    }
    return { ok: true, ...normalized, model, raw: json, estTokens: normalized.usage.total_tokens };
  } catch (e: any) {
    const msg = String(e?.message || e);
    if (msg === "timeout")
      return { ok: false, status: 408, errorCode: "timeout", message: "Timeout" };
    return { ok: false, status: 0, errorCode: "unavailable", message: msg };
  }
}

// ---- GEMINI (Google AI Studio) ----
// Aceita conteúdo multimodal no formato OpenAI (texto + image_url com data URL).
function toGeminiParts(content: string | null | any[]): any[] {
  if (!Array.isArray(content)) return [{ text: content ?? "" }];
  const parts: any[] = [];
  for (const c of content) {
    if (c?.type === "text") parts.push({ text: c.text ?? "" });
    else if (c?.type === "image_url") {
      const url: string = c.image_url?.url ?? "";
      const m = /^data:([^;]+);base64,(.*)$/.exec(url);
      if (m) parts.push({ inlineData: { mimeType: m[1], data: m[2] } });
      else if (url) parts.push({ text: `[imagem: ${url}]` });
    }
  }
  return parts.length ? parts : [{ text: "" }];
}
async function gemini(
  req: ChatRequest,
  apiKey: string,
  baseUrl: string,
  defaultModel: string,
): Promise<AdapterResult> {
  const model = req.model || defaultModel;
  const system = req.messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n");
  const contents = req.messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: toGeminiParts(m.content as any),
    }));
  const url = `${baseUrl}/models/${model}:generateContent?key=${apiKey}`;
  try {
    const res = await withTimeout(
      fetch(url, {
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
      }),
    );
    const text = await res.text();
    if (!res.ok) return classify(res.status, text);
    const json = JSON.parse(text);
    const out = json?.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join("") ?? "";
    const normalized = normalizeCompletion(
      {
        choices: [{ message: { content: out } }],
        usage: json.usageMetadata
          ? {
              prompt_tokens: json.usageMetadata.promptTokenCount,
              completion_tokens:
                (json.usageMetadata.candidatesTokenCount ?? 0) +
                (json.usageMetadata.thoughtsTokenCount ?? 0),
              total_tokens: json.usageMetadata.totalTokenCount,
            }
          : undefined,
      },
      req,
    );
    return { ok: true, ...normalized, model, raw: json, estTokens: normalized.usage.total_tokens };
  } catch (e: any) {
    const msg = String(e?.message || e);
    if (msg === "timeout")
      return { ok: false, status: 408, errorCode: "timeout", message: "Timeout" };
    return { ok: false, status: 0, errorCode: "unavailable", message: msg };
  }
}

// ---- CLOUDFLARE WORKERS AI ----
async function cloudflare(
  req: ChatRequest,
  apiToken: string,
  defaultModel: string,
): Promise<AdapterResult> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!accountId)
    return { ok: false, status: 0, errorCode: "auth", message: "CLOUDFLARE_ACCOUNT_ID not set" };
  const model = req.model || defaultModel;
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`;
  try {
    const res = await withTimeout(
      fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiToken}` },
        body: JSON.stringify({
          messages: req.messages,
          temperature: req.temperature,
          max_tokens: req.max_tokens,
        }),
      }),
    );
    const text = await res.text();
    if (!res.ok) return classify(res.status, text);
    const json = JSON.parse(text);
    const out = json?.result?.response ?? "";
    const normalized = normalizeCompletion(
      { choices: [{ message: { content: out } }], usage: json.result?.usage },
      req,
    );
    return { ok: true, ...normalized, model, raw: json, estTokens: normalized.usage.total_tokens };
  } catch (e: any) {
    const msg = String(e?.message || e);
    if (msg === "timeout")
      return { ok: false, status: 408, errorCode: "timeout", message: "Timeout" };
    return { ok: false, status: 0, errorCode: "unavailable", message: msg };
  }
}

export interface ProviderRow {
  slug: string;
  base_url: string;
  default_model: string | null;
  secret_name: string;
  /** V42: chave própria do membro (aberta no servidor); quando vem, substitui o segredo do admin */
  api_key?: string;
}

/** Provedor de acesso anônimo (sem conta): secret_name = KEYLESS, não manda Authorization. */
export const KEYLESS = "KEYLESS";
export function getProviderSecret(secret_name: string): string | undefined {
  if (secret_name === KEYLESS) return "";
  // Puter conectado pela conta (login com e-mail na aba "Time do Puter"): token guardado pela Nexus
  if (secret_name === "PUTER_ACCOUNT") return process.env.PUTER_API_KEY || (globalThis as any).__nexusPuterToken || undefined;
  return process.env[secret_name];
}

export async function callProvider(p: ProviderRow, req: ChatRequest): Promise<AdapterResult> {
  if (p.slug === "devai") {
    try {
      const { getDevAISettings, getDevAIKeys } = await import("./devai.server");
      const dev = getDevAISettings();
      const model = req.model || p.default_model || "";
      if (!model) {
        return {
          ok: false,
          status: 400,
          errorCode: "bad_request",
          message: "Selecione um modelo disponível do DEV IA MEGATRON.",
        };
      }
      // Nexus X: quando o toggle de prioridade inicia pelo Opus, tenta os Claude
      // disponíveis e depois os modelos fortes do mesmo gateway antes de voltar à fila.
      const modelOrder = model === "claude-opus-5-6"
        ? [
            "claude-opus-5-6",
            "claude-sonnet-5-5",
            "claude-fable-5.2",
            "gpt-6.3-astra",
            "kimi-k3.1-pro",
          ]
        : [model];
      let result: AdapterResult | undefined;
      const keys = getDevAIKeys();
      for (const candidate of modelOrder) {
        let authFailed = true;
        for (const apiKey of keys) {
          result = await openAiCompatible({
            baseUrl: `${dev.baseUrl}/v1`,
            apiKey,
            defaultModel: "",
            req: { ...req, model: candidate },
          });
          if (result.ok) return result;
          if (result.status !== 401 && result.status !== 403) {
            authFailed = false;
            break;
          }
        }
        // Uma chave rejeitada não deve ser confundida com modelo indisponível.
        if (authFailed && result) return result;
      }
      return result ?? { ok: false, status: 0, errorCode: "auth", message: "DEV.AI sem chave configurada." };
    } catch (e: any) {
      return { ok: false, status: 0, errorCode: "auth", message: e?.message || "DEV.AI não autorizada" };
    }
  }
  p = resolveOmniRow(p); // OmniRoute: endereço e modelo vêm de NEXUS_AI_BASE_URL / NEXUS_AI_DEFAULT_MODEL
  if (p.slug === "omniroute" && !(req.model || p.default_model))
    return {
      ok: false,
      status: 0,
      errorCode: "bad_request",
      message: "OmniRoute sem modelo definido (NEXUS_AI_DEFAULT_MODEL ou IA → Especialidades)",
    };
  const key = p.api_key ?? getProviderSecret(p.secret_name);
  if (key === undefined || (!key && p.secret_name !== KEYLESS))
    return { ok: false, status: 0, errorCode: "auth", message: `Missing ${p.secret_name}` };
  const model = req.model || p.default_model || "";

  switch (p.slug) {
    case "puter": {
      // Puter pela conta conectada: mesmo caminho do puter.js (drivers/call)
      const { puterChat } = await import("./puter-media.server");
      const r = await puterChat(key, { messages: req.messages as any[], model, temperature: req.temperature, max_tokens: req.max_tokens });
      if (!r.ok) return { ok: false, status: r.status, errorCode: r.errorCode, message: r.message };
      return { ok: true, text: r.text, model: r.model, raw: r.raw, estTokens: r.usage.total_tokens, usage: r.usage as any, finishReason: "stop" };
    }
    case "openrouter":
      return openAiCompatible({
        baseUrl: p.base_url,
        apiKey: key,
        defaultModel: p.default_model || "",
        req,
        extraHeaders: { "HTTP-Referer": "https://nexus-ia.lovable.app", "X-Title": "Nexus IA" },
      });
    case "groq":
    case "deepseek": // V57.4: OpenAI-compatível (api.deepseek.com/v1)
    case "cerebras":
    case "mistral":
    case "deepinfra":
    case "sambanova":
    case "nvidia":
    case "fireworks":
    case "novita":
    case "cohere":
      return openAiCompatible({
        baseUrl: p.base_url,
        apiKey: key,
        defaultModel: p.default_model || "",
        req,
      });
    case "github":
      return openAiCompatible({
        baseUrl: p.base_url,
        apiKey: key,
        defaultModel: p.default_model || "",
        req,
      });
    case "gemini":
      if (hasToolContext(req))
        return openAiCompatible({
          baseUrl: `${p.base_url.replace(/\/$/, "")}/openai`,
          apiKey: key,
          defaultModel: p.default_model || "gemini-2.5-flash",
          req,
        });
      return gemini({ ...req, model }, key, p.base_url, p.default_model || "gemini-2.0-flash");
    case "cloudflare":
      if (hasToolContext(req))
        return {
          ok: false,
          status: 422,
          errorCode: "tools_unsupported",
          message: "Cloudflare adapter has no OpenAI tool contract",
        };
      return cloudflare(req, key, p.default_model || "@cf/meta/llama-3.1-8b-instruct");
    default:
      return openAiCompatible({
        baseUrl: p.base_url,
        apiKey: key,
        defaultModel: p.default_model || "",
        req,
      });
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

// ---------- Streaming real (SSE) ----------
// Retorna a resposta HTTP do provedor já em streaming no formato OpenAI, ou um erro classificado.
// Só para provedores com endpoint OpenAI-compatível (Gemini usa a superfície /openai).
export function supportsNativeStream(p: ProviderRow, req: ChatRequest) {
  if (hasToolContext(req)) return false; // tool calling segue pelo caminho validado sem streaming
  return p.slug !== "cloudflare" && p.slug !== "puter" && p.slug !== "devai";
}

export async function openProviderStream(
  p: ProviderRow,
  req: ChatRequest,
): Promise<{ ok: true; response: Response; model: string } | (AdapterResult & { ok: false })> {
  p = resolveOmniRow(p);
  if (p.slug === "devai") {
    try {
      const { getDevAISettings, getDevAIKeys } = await import("./devai.server");
      const dev = getDevAISettings();
      const model = req.model || p.default_model || process.env.DEVAI_DEFAULT_MODEL || "";
      if (!model)
        return { ok: false, status: 0, errorCode: "bad_request", message: "Nenhum modelo DEV.AI foi selecionado." };
      let lastAuth: AdapterResult | undefined;
      for (const apiKey of getDevAIKeys()) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort("timeout"), DEFAULT_TIMEOUT_MS);
        try {
          const res = await fetch(`${dev.baseUrl}/v1/chat/completions`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
            signal: controller.signal,
            body: JSON.stringify({ model, messages: req.messages, temperature: req.temperature, max_tokens: req.max_tokens, stream: true }),
          });
          clearTimeout(timer);
          if (res.status === 401 || res.status === 403) {
            lastAuth = classify(res.status, await res.text().catch(() => ""));
            continue;
          }
          if (!res.ok || !res.body) return classify(res.status, await res.text().catch(() => ""));
          if (!(res.headers.get("content-type") || "").includes("event-stream"))
            return { ok: false, status: 415, errorCode: "unavailable", message: "DEV.AI Gateway não retornou stream." };
          return { ok: true, response: res, model };
        } catch (e: any) {
          clearTimeout(timer);
          const msg = String(e?.message || e);
          if (msg.includes("timeout") || e?.name === "AbortError") return { ok: false, status: 408, errorCode: "timeout", message: "Timeout" };
          return { ok: false, status: 0, errorCode: "unavailable", message: msg };
        }
      }
      return lastAuth ?? { ok: false, status: 0, errorCode: "auth", message: "DEV.AI sem chave configurada." };
    } catch (e: any) {
      return { ok: false, status: 0, errorCode: "auth", message: e?.message || "DEV.AI não autorizada" };
    }
  }
  const key = p.api_key ?? getProviderSecret(p.secret_name);
  if (key === undefined || (!key && p.secret_name !== KEYLESS))
    return { ok: false, status: 0, errorCode: "auth", message: `Missing ${p.secret_name}` };
  const base = p.slug === "gemini" ? `${p.base_url.replace(/\/$/, "")}/openai` : p.base_url;
  const model = req.model || p.default_model || (p.slug === "gemini" ? "gemini-2.5-flash" : "");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(key ? { Authorization: `Bearer ${key}` } : {}),
  };
  if (p.slug === "openrouter") {
    headers["HTTP-Referer"] = "https://nexus-ia.lovable.app";
    headers["X-Title"] = "Nexus IA";
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort("timeout"), DEFAULT_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model,
        messages: req.messages,
        temperature: req.temperature,
        max_tokens: req.max_tokens,
        stream: true,
      }),
    });
    clearTimeout(timer);
    if (!res.ok || !res.body) return classify(res.status, await res.text().catch(() => ""));
    const ct = res.headers.get("content-type") || "";
    if (!ct.includes("event-stream")) {
      // Provedor ignorou stream:true e mandou JSON: trata como falha para tentar o próximo.
      return {
        ok: false,
        status: 415,
        errorCode: "unavailable",
        message: "Provider did not stream",
      };
    }
    return { ok: true, response: res, model };
  } catch (e: any) {
    clearTimeout(timer);
    const msg = String(e?.message || e);
    if (msg.includes("timeout") || e?.name === "AbortError")
      return { ok: false, status: 408, errorCode: "timeout", message: "Timeout" };
    return { ok: false, status: 0, errorCode: "unavailable", message: msg };
  }
}
