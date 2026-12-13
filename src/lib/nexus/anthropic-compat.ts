// Conversão entre o formato da API do Claude (Anthropic Messages) e o formato OpenAI usado
// internamente pelo gateway. Puro (sem rede) para ser testável.
import type { ChatMessage, ChatRequest } from "./adapters";

type Block =
  | { type: "text"; text: string }
  | {
      type: "image";
      source: { type: "base64"; media_type: string; data: string } | { type: "url"; url: string };
    }
  | { type: "tool_use"; id: string; name: string; input: unknown }
  | { type: "tool_result"; tool_use_id: string; content?: string | Block[]; is_error?: boolean }
  | { type: string; [k: string]: unknown };

export type AnthropicRequest = {
  model?: string;
  system?: string | { type: "text"; text: string }[];
  messages: { role: "user" | "assistant"; content: string | Block[] }[];
  max_tokens?: number;
  temperature?: number;
  stream?: boolean;
  tools?: { name: string; description?: string; input_schema?: unknown }[];
  tool_choice?: { type: "auto" | "any" | "tool" | "none"; name?: string };
  stop_sequences?: string[];
};

function blocksText(content: string | Block[] | undefined): string {
  if (content == null) return "";
  if (typeof content === "string") return content;
  return content
    .map((b: any) =>
      b.type === "text" ? b.text : b.type === "tool_result" ? blocksText(b.content) : "",
    )
    .filter(Boolean)
    .join("\n");
}

export function anthropicToOpenAI(body: AnthropicRequest): ChatRequest {
  const messages: ChatMessage[] = [];
  const system =
    typeof body.system === "string"
      ? body.system
      : (body.system ?? []).map((b) => b.text).join("\n");
  if (system) messages.push({ role: "system", content: system });

  for (const m of body.messages) {
    if (typeof m.content === "string") {
      messages.push({ role: m.role, content: m.content });
      continue;
    }
    if (m.role === "assistant") {
      const text = m.content
        .filter((b: any) => b.type === "text")
        .map((b: any) => b.text)
        .join("");
      const calls = m.content
        .filter((b: any) => b.type === "tool_use")
        .map((b: any) => ({
          id: b.id,
          type: "function" as const,
          function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) },
        }));
      messages.push({
        role: "assistant",
        content: text || (calls.length ? null : ""),
        ...(calls.length ? { tool_calls: calls } : {}),
      });
      continue;
    }
    // usuário: tool_result vira mensagens "tool"; texto e imagens viram conteúdo do usuário
    const results = m.content.filter((b: any) => b.type === "tool_result") as any[];
    for (const r of results) {
      messages.push({
        role: "tool",
        tool_call_id: r.tool_use_id,
        content: blocksText(r.content) || (r.is_error ? "erro" : ""),
      });
    }
    const rest = m.content.filter((b: any) => b.type !== "tool_result") as any[];
    if (rest.length) {
      const hasImage = rest.some((b) => b.type === "image");
      if (!hasImage) {
        messages.push({
          role: "user",
          content: rest.map((b) => (b.type === "text" ? b.text : "")).join("\n"),
        });
      } else {
        const parts = rest.map((b) =>
          b.type === "image"
            ? {
                type: "image_url",
                image_url: {
                  url:
                    b.source?.type === "url"
                      ? b.source.url
                      : `data:${b.source?.media_type};base64,${b.source?.data}`,
                },
              }
            : { type: "text", text: b.text ?? "" },
        );
        messages.push({ role: "user", content: parts as any });
      }
    }
  }

  const tools = body.tools?.length
    ? body.tools.map((t) => ({
        type: "function" as const,
        function: {
          name: t.name,
          description: t.description,
          parameters: (t.input_schema as any) ?? { type: "object", properties: {} },
        },
      }))
    : undefined;

  let tool_choice: any;
  if (body.tool_choice?.type === "any") tool_choice = "required";
  else if (body.tool_choice?.type === "tool" && body.tool_choice.name)
    tool_choice = { type: "function", function: { name: body.tool_choice.name } };
  else if (body.tool_choice?.type === "none") tool_choice = "none";
  else if (tools) tool_choice = "auto";

  return {
    model: body.model && !/^claude/i.test(body.model) ? body.model : undefined,
    messages,
    max_tokens: body.max_tokens,
    temperature: body.temperature,
    ...(tools ? { tools, tool_choice } : {}),
  } as ChatRequest;
}

export function stopReason(finish?: string | null, hasTools?: boolean) {
  if (hasTools || finish === "tool_calls") return "tool_use";
  if (finish === "length") return "max_tokens";
  return "end_turn";
}

export function openAIResultToAnthropic(r: {
  text: string;
  model: string;
  toolCalls?: { id: string; function: { name: string; arguments: string } }[];
  finishReason?: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  est_tokens?: number;
}) {
  const content: any[] = [];
  if (r.text) content.push({ type: "text", text: r.text });
  for (const c of r.toolCalls ?? []) {
    let input: unknown = {};
    try {
      input = JSON.parse(c.function.arguments || "{}");
    } catch {
      input = { raw: c.function.arguments };
    }
    content.push({ type: "tool_use", id: c.id, name: c.function.name, input });
  }
  return {
    id: `msg_nexus_${Date.now().toString(36)}`,
    type: "message",
    role: "assistant",
    model: r.model,
    content,
    stop_reason: stopReason(r.finishReason, Boolean(r.toolCalls?.length)),
    stop_sequence: null,
    usage: {
      input_tokens: r.usage?.prompt_tokens ?? 0,
      output_tokens: r.usage?.completion_tokens ?? r.est_tokens ?? 0,
    },
  };
}

/** Transforma SSE OpenAI (chat.completion.chunk) em SSE no formato Anthropic. */
export function openAISseToAnthropic(model: string): TransformStream<Uint8Array, Uint8Array> {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  let buf = "";
  let started = false;
  let outTokens = 0;
  let finish: string | null = null;
  const send = (c: TransformStreamDefaultController<Uint8Array>, event: string, data: unknown) =>
    c.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
  const start = (c: TransformStreamDefaultController<Uint8Array>) => {
    if (started) return;
    started = true;
    send(c, "message_start", {
      type: "message_start",
      message: {
        id: `msg_nexus_${Date.now().toString(36)}`,
        type: "message",
        role: "assistant",
        model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 0, output_tokens: 0 },
      },
    });
    send(c, "content_block_start", {
      type: "content_block_start",
      index: 0,
      content_block: { type: "text", text: "" },
    });
  };
  return new TransformStream({
    transform(chunk, c) {
      buf += dec.decode(chunk, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        const t = line.trim();
        if (!t.startsWith("data:")) continue;
        const payload = t.slice(5).trim();
        if (payload === "[DONE]") continue;
        try {
          const j = JSON.parse(payload);
          start(c);
          const delta = j?.choices?.[0]?.delta?.content;
          if (delta) {
            outTokens += Math.ceil(delta.length / 4);
            send(c, "content_block_delta", {
              type: "content_block_delta",
              index: 0,
              delta: { type: "text_delta", text: delta },
            });
          }
          const f = j?.choices?.[0]?.finish_reason;
          if (f) finish = f;
        } catch {
          /* linha parcial ou keep-alive */
        }
      }
    },
    flush(c) {
      start(c);
      send(c, "content_block_stop", { type: "content_block_stop", index: 0 });
      send(c, "message_delta", {
        type: "message_delta",
        delta: { stop_reason: stopReason(finish), stop_sequence: null },
        usage: { output_tokens: outTokens },
      });
      send(c, "message_stop", { type: "message_stop" });
    },
  });
}
