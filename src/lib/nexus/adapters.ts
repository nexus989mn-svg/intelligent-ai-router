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

// ---- DEV.AI: Claude usa o protocolo Anthropic; os demais modelos usam OpenAI ----
async function devAiAnthropic(
  req: ChatRequest,
  apiKey: string,
  baseUrl: string,
  defaultModel: string,
): Promise<AdapterResult> {
  const model = req.model || defaultModel;
  const system = req.messages.filter((m) => m.role === "system").map((m) => m.content || "").join("\n");
  const messages: any[] = [];
  for (const message of req.messages) {
    if (message.role === "system") continue;
    if (message.role === "tool") {
      messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: message.tool_call_id, content: message.content || "" }] });
      continue;
    }
    const role = message.role === "assistant" ? "assistant" : "user";
    const blocks: any[] = [];
    const rawContent: any = message.content;
    if (typeof rawContent === "string" && rawContent) blocks.push({ type: "text", text: rawContent });
    else if (Array.isArray(rawContent)) {
      for (const part of rawContent) {
        if (part?.type === "text" && typeof part.text === "string") blocks.push({ type: "text", text: part.text });
        else if (part?.type === "image_url") {
          const url = part.image_url?.url || "";
          const match = /^data:([^;]+);base64,(.+)$/.exec(url);
          if (match) blocks.push({ type: "image", source: { type: "base64", media_type: match[1], data: match[2] } });
        }
      }
    }
    if (role === "assistant" && message.tool_calls?.length) {
      for (const call of message.tool_calls) {
        let input: any = {};
        try { input = JSON.parse(call.function.arguments || "{}"); } catch { input = {}; }
        blocks.push({ type: "tool_use", id: call.id, name: call.function.name, input });
      }
    }
    if (blocks.length) messages.push({ role, content: blocks });
  }

  const body: any = {
    model,
    max_tokens: req.max_tokens || 4096,
    messages,
    temperature: req.temperature,
    ...(system ? { system } : {}),
  };
  if (req.tools?.length) body.tools = req.tools.map((tool) => ({
    name: tool.function.name,
    description: tool.function.description || "",
    input_schema: tool.function.parameters || { type: "object", properties: {} },
  }));
  if (req.tool_choice === "auto" || req.tool_choice === "none") body.tool_choice = { type: "auto" };
  else if (req.tool_choice === "required") body.tool_choice = { type: "any" };
  else if (req.tool_choice && typeof req.tool_choice === "object") body.tool_choice = { type: "tool", name: req.tool_choice.function.name };

  try {
    const base = baseUrl.replace(/\/+$/, "").replace(/\/v1$/, "");
    const res = await withTimeout(fetch(`${base}/v1/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(body),
    }));
    const rawText = await res.text();
    if (!res.ok) return classify(res.status, rawText);
    const json = JSON.parse(rawText);
    const text = (json.content || []).filter((block: any) => block.type === "text").map((block: any) => block.text || "").join("");
    const toolCalls = (json.content || []).filter((block: any) => block.type === "tool_use").map((block: any) => ({
      id: block.id,
      type: "function",
      function: { name: block.name, arguments: JSON.stringify(block.input || {}) },
    }));
    const normalized = normalizeCompletion({
      choices: [{
        message: { content: text, tool_calls: toolCalls },
        finish_reason: json.stop_reason === "tool_use" ? "tool_calls" : json.stop_reason === "max_tokens" ? "length" : "stop",
      }],
      usage: {
        prompt_tokens: json.usage?.input_tokens,
        completion_tokens: json.usage?.output_tokens,
        total_tokens: (json.usage?.input_tokens || 0) + (json.usage?.output_tokens || 0),
      },
    }, req);
    return { ok: true, ...normalized, model, raw: json, estTokens: normalized.usage.total_tokens };
  } catch (e: any) {
    const msg = String(e?.message || e);
    if (msg === "timeout") return { ok: false, status: 408, errorCode: "timeout", message: "Timeout" };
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
      const { getDevAIConfig } = await import("./devai.server");
      const dev = await getDevAIConfig();
      const model = req.model || p.default_model || dev.model;
      const selected = dev.models.find((item) => item.id === model);
      if (!selected) return { ok: false, status: 400, errorCode: "bad_request", message: `Modelo DEV.AI não encontrado: ${model}` };
      const request = { ...req, model };
      if (model.toLowerCase().startsWith("claude")) {
        return devAiAnthropic(request, dev.apiKey, dev.baseUrl, model);
      }
      const base = dev.baseUrl.replace(/\/+$/, "").replace(/\/v1$/, "") + "/v1";
      return openAiCompatible({
        baseUrl: base,
        apiKey: dev.apiKey,
        defaultModel: model,
        req: request,
        extraHeaders: { "x-api-key": dev.apiKey },
      });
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
