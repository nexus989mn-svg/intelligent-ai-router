// API no formato do Claude (Anthropic Messages) — POST /api/public/v1/messages
// Autenticação: "x-api-key: <NEXUS_GATEWAY_TOKEN>" (como no SDK da Anthropic) ou "Authorization: Bearer".
// Usa a mesma fila de provedores do /chat/completions. O campo "model" com nome "claude-*"
// é tratado como automático (nexus-auto); qualquer outro modelo cadastrado pode ser pedido.
import { createFileRoute } from "@tanstack/react-router";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, x-api-key, anthropic-version, anthropic-beta, X-Requested-With, Accept, Origin",
  "Access-Control-Max-Age": "86400",
};

function authOk(req: Request) {
  const token = process.env.NEXUS_GATEWAY_TOKEN;
  // V42: fechado quando a chave de proteção não está configurada (antes liberava tudo)
  if (!token || token.length < 16) return false;
  const bearer = req.headers.get("authorization") || "";
  return bearer === `Bearer ${token}` || req.headers.get("x-api-key") === token;
}

function err(type: string, message: string, status: number) {
  return new Response(JSON.stringify({ type: "error", error: { type, message } }), {
    status,
    headers: { "Content-Type": "application/json", ...CORS },
  });
}

export const Route = createFileRoute("/api/public/v1/messages")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      POST: async ({ request }) => {
        {
          const { rateLimit } = await import("@/lib/nexus/security.server");
          const limited = rateLimit(request, "v1/messages");
          if (limited) return limited;
        }
        // V44: chave do membro (nxk_…) roda no painel DELE
        const { memberKeyScope } = await import("@/lib/nexus/member-api.server");
        const keyed = await memberKeyScope(request);
        if (keyed && "error" in keyed) return err("authentication_error", keyed.error.message, keyed.error.status);
        if (!keyed && !authOk(request)) return err("authentication_error", "invalid x-api-key", 401);
        const { runWithGatewayAccess } = await import("@/lib/nexus/access.server");
        return runWithGatewayAccess(keyed ? keyed.access : null, () => handleMessages(request));
      },
    },
  },
});

async function handleMessages(request: Request): Promise<Response> {
      {
        const body = await request.json().catch(() => null);
        if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
          return err("invalid_request_error", "messages: field required", 400);
        }
        const { anthropicToOpenAI, openAIResultToAnthropic, openAISseToAnthropic, stopReason } =
          await import("@/lib/nexus/anthropic-compat");
        const { hasToolContext } = await import("@/lib/nexus/tool-calling");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { runGateway, runGatewayStream } = await import("@/lib/nexus/gateway");

        const req = anthropicToOpenAI(body);
        {
          const { wantsApiSkills, withApiSkills } = await import("@/lib/nexus/skills.server");
          if (wantsApiSkills(request, body))
            req.messages = (await withApiSkills(supabaseAdmin, req.messages)).messages;
        }
        const modelLabel = typeof body.model === "string" ? body.model : "nexus-auto";

        if (body.stream === true && !hasToolContext(req)) {
          const live = await runGatewayStream(supabaseAdmin, req);
          if (!live.ok)
            return err(
              live.error.startsWith("Model not available") ? "not_found_error" : "api_error",
              live.error,
              live.error.startsWith("Model not available") ? 404 : 529,
            );
          return new Response(live.stream.pipeThrough(openAISseToAnthropic(modelLabel)), {
            headers: {
              "Content-Type": "text/event-stream",
              "Cache-Control": "no-cache",
              "X-Nexus-Provider": live.provider_slug,
              ...CORS,
            },
          });
        }

        const r = await runGateway(supabaseAdmin, req);
        if (!r.ok)
          return err(
            r.error.startsWith("Model not available") ? "not_found_error" : "api_error",
            r.error,
            r.error.startsWith("Model not available") ? 404 : 529,
          );
        const msg = {
          ...openAIResultToAnthropic({ ...r, model: modelLabel }),
          nexus: { provider: r.provider_slug, attempts: r.attempts, latency_ms: r.latency_ms },
        };

        if (body.stream === true) {
          // Tools com stream: devolve o resultado completo em eventos no formato Anthropic.
          const enc = new TextEncoder();
          const ev = (e: string, d: unknown) =>
            enc.encode(`event: ${e}\ndata: ${JSON.stringify(d)}\n\n`);
          const stream = new ReadableStream<Uint8Array>({
            start(c) {
              c.enqueue(
                ev("message_start", {
                  type: "message_start",
                  message: { ...msg, content: [], stop_reason: null },
                }),
              );
              msg.content.forEach((block: any, index: number) => {
                if (block.type === "text") {
                  c.enqueue(
                    ev("content_block_start", {
                      type: "content_block_start",
                      index,
                      content_block: { type: "text", text: "" },
                    }),
                  );
                  c.enqueue(
                    ev("content_block_delta", {
                      type: "content_block_delta",
                      index,
                      delta: { type: "text_delta", text: block.text },
                    }),
                  );
                } else {
                  c.enqueue(
                    ev("content_block_start", {
                      type: "content_block_start",
                      index,
                      content_block: { ...block, input: {} },
                    }),
                  );
                  c.enqueue(
                    ev("content_block_delta", {
                      type: "content_block_delta",
                      index,
                      delta: {
                        type: "input_json_delta",
                        partial_json: JSON.stringify(block.input),
                      },
                    }),
                  );
                }
                c.enqueue(ev("content_block_stop", { type: "content_block_stop", index }));
              });
              c.enqueue(
                ev("message_delta", {
                  type: "message_delta",
                  delta: {
                    stop_reason: stopReason(r.finishReason, Boolean(r.toolCalls?.length)),
                    stop_sequence: null,
                  },
                  usage: msg.usage,
                }),
              );
              c.enqueue(ev("message_stop", { type: "message_stop" }));
              c.close();
            },
          });
          return new Response(stream, {
            headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", ...CORS },
          });
        }

        return new Response(JSON.stringify(msg), {
          headers: { "Content-Type": "application/json", ...CORS },
        });
      }
}
