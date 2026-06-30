// OpenAI-compatible public gateway endpoint for n8n / HTTP Request nodes.
// POST /api/public/v1/chat/completions
// Header: Authorization: Bearer <NEXUS_GATEWAY_TOKEN>
import { createFileRoute } from "@tanstack/react-router";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, Accept, Origin",
  "Access-Control-Max-Age": "86400",
};

function authOk(req: Request) {
  const token = process.env.NEXUS_GATEWAY_TOKEN;
  if (!token) return true; // open if not configured (initial bootstrap)
  const h = req.headers.get("authorization") || "";
  return h === `Bearer ${token}`;
}

function json(data: unknown, init?: ResponseInit) {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: { "Content-Type": "application/json", ...CORS, ...(init?.headers || {}) },
  });
}

function streamCompletion(result: {
  text: string;
  model: string;
  provider_slug: string;
  provider_name: string;
  attempts: number;
  latency_ms: number;
}) {
  const encoder = new TextEncoder();
  const id = `nexus-${Date.now()}`;
  const created = Math.floor(Date.now() / 1000);
  const payloads = [
    {
      id,
      object: "chat.completion.chunk",
      created,
      model: result.model,
      choices: [{ index: 0, delta: { role: "assistant" }, finish_reason: null }],
    },
    {
      id,
      object: "chat.completion.chunk",
      created,
      model: result.model,
      choices: [{ index: 0, delta: { content: result.text }, finish_reason: null }],
      nexus: {
        provider: result.provider_slug,
        provider_name: result.provider_name,
        attempts: result.attempts,
        latency_ms: result.latency_ms,
      },
    },
    {
      id,
      object: "chat.completion.chunk",
      created,
      model: result.model,
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
    },
  ];
  const stream = new ReadableStream({
    start(controller) {
      for (const payload of payloads) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      }
      controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      controller.close();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive", ...CORS },
  });
}

export const Route = createFileRoute("/api/public/v1/chat/completions")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      POST: async ({ request }) => {
        if (!authOk(request)) {
          return json({ error: { message: "Unauthorized" } }, { status: 401 });
        }
        const body = await request.json().catch(() => null);
        if (!body || !Array.isArray(body.messages)) {
          return json({ error: { message: "Invalid request: messages required" } }, { status: 400 });
        }
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { runGateway } = await import("@/lib/nexus/gateway");
        const result = await runGateway(supabaseAdmin, {
          model: body.model,
          messages: body.messages,
          temperature: body.temperature,
          max_tokens: body.max_tokens ?? body.max_completion_tokens,
        });
        if (!result.ok) {
          const status = result.error.startsWith("Model not available") ? 400 : 502;
          return json({
            error: { message: result.error, attempts: result.attempts, tried: result.tried },
          }, { status });
        }
        if (body.stream === true) return streamCompletion(result);
        const openaiResp = {
          id: `nexus-${Date.now()}`,
          object: "chat.completion",
          created: Math.floor(Date.now() / 1000),
          model: result.model,
          choices: [{
            index: 0,
            message: { role: "assistant", content: result.text },
            finish_reason: "stop",
          }],
          usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: result.est_tokens },
          nexus: {
            provider: result.provider_slug,
            provider_name: result.provider_name,
            attempts: result.attempts,
            latency_ms: result.latency_ms,
          },
        };
        return json(openaiResp);
      },
    },
  },
});
