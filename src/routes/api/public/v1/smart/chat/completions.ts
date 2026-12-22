// Smart Routing — endpoint OpenAI-compatível ISOLADO para o Bolt DLY.
// NÃO altera /api/public/v1/chat.completions nem /models existentes.
// POST /api/public/v1/smart/chat/completions
import { createFileRoute } from "@tanstack/react-router";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, Accept, Origin",
  "Access-Control-Max-Age": "86400",
};
const JSONH = { "Content-Type": "application/json", ...CORS };

function authOk(req: Request) {
  const token = process.env.NEXUS_GATEWAY_TOKEN;
  // V42: fechado quando a chave de proteção não está configurada (antes liberava tudo)
  if (!token || token.length < 16) return false;
  return (req.headers.get("authorization") || "") === `Bearer ${token}`;
}

export const Route = createFileRoute("/api/public/v1/smart/chat/completions")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      POST: async ({ request }) => {
        {
          const { rateLimit } = await import("@/lib/nexus/security.server");
          const limited = rateLimit(request, "v1/smart/chat/completions");
          if (limited) return limited;
        }
        if (!authOk(request)) {
          return new Response(JSON.stringify({ error: { message: "Unauthorized" } }), {
            status: 401,
            headers: JSONH,
          });
        }
        let body: any;
        try {
          body = await request.json();
        } catch {
          return new Response(JSON.stringify({ error: { message: "JSON inválido" } }), {
            status: 400,
            headers: JSONH,
          });
        }
        const messages = Array.isArray(body?.messages) ? body.messages : [];
        if (messages.length === 0) {
          return new Response(JSON.stringify({ error: { message: "messages obrigatório" } }), {
            status: 400,
            headers: JSONH,
          });
        }
        const prompt =
          messages
            .filter((m: any) => m?.role !== "system")
            .map((m: any) =>
              typeof m.content === "string"
                ? m.content
                : Array.isArray(m.content)
                  ? m.content.map((c: any) => c?.text ?? "").join("\n")
                  : "",
            )
            .join("\n\n")
            .trim() || messages.map((m: any) => String(m.content ?? "")).join("\n");

        const normalized = messages.map((m: any) => ({
          role: m.role === "assistant" ? "assistant" : m.role === "system" ? "system" : "user",
          content:
            typeof m.content === "string"
              ? m.content
              : Array.isArray(m.content)
                ? m.content.map((c: any) => c?.text ?? "").join("\n")
                : String(m.content ?? ""),
        }));

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { runSmartRouting } = await import("@/lib/nexus/smart/router");
        const res = await runSmartRouting(supabaseAdmin, {
          prompt,
          messages: normalized,
          temperature: typeof body?.temperature === "number" ? body.temperature : undefined,
          maxTokens: body?.max_tokens ?? body?.max_completion_tokens,
          source: "bolt",
        });

        if (!res.ok) {
          return new Response(
            JSON.stringify({
              error: { message: res.error ?? "Smart Routing falhou", type: "smart_routing_error" },
            }),
            { status: 502, headers: JSONH },
          );
        }

        const id = `smartcmpl-${res.jobId}`;
        const created = Math.floor(Date.now() / 1000);
        const modelId = "nexus-code";

        if (body?.stream) {
          const encoder = new TextEncoder();
          const text = res.text ?? "";
          const stream = new ReadableStream({
            start(controller) {
              const send = (obj: any) =>
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
              send({
                id,
                object: "chat.completion.chunk",
                created,
                model: modelId,
                choices: [
                  { index: 0, delta: { role: "assistant", content: "" }, finish_reason: null },
                ],
              });
              const size = 400;
              for (let i = 0; i < text.length; i += size) {
                send({
                  id,
                  object: "chat.completion.chunk",
                  created,
                  model: modelId,
                  choices: [
                    { index: 0, delta: { content: text.slice(i, i + size) }, finish_reason: null },
                  ],
                });
              }
              send({
                id,
                object: "chat.completion.chunk",
                created,
                model: modelId,
                choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
              });
              controller.enqueue(encoder.encode("data: [DONE]\n\n"));
              controller.close();
            },
          });
          return new Response(stream, {
            headers: {
              "Content-Type": "text/event-stream",
              "Cache-Control": "no-cache",
              Connection: "keep-alive",
              ...CORS,
            },
          });
        }

        return new Response(
          JSON.stringify({
            id,
            object: "chat.completion",
            created,
            model: modelId,
            choices: [
              {
                index: 0,
                message: { role: "assistant", content: res.text },
                finish_reason: "stop",
              },
            ],
            usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: res.estTokens ?? 0 },
            nexus: {
              queue: "project-queue",
              routed_model: res.model,
              provider: res.provider,
              task_kind: res.taskKind,
              task_size: res.taskSize,
              attempts: res.attempts,
              fallbacks: res.fallbacks,
              cached: res.cached,
              latency_ms: res.latencyMs,
            },
          }),
          { headers: JSONH },
        );
      },
    },
  },
});
