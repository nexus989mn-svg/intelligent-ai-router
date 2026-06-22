// OpenAI-compatible public gateway endpoint for n8n / HTTP Request nodes.
// POST /api/public/v1/chat/completions
// Header: Authorization: Bearer <NEXUS_GATEWAY_TOKEN>
import { createFileRoute } from "@tanstack/react-router";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function authOk(req: Request) {
  const token = process.env.NEXUS_GATEWAY_TOKEN;
  if (!token) return true; // open if not configured (initial bootstrap)
  const h = req.headers.get("authorization") || "";
  return h === `Bearer ${token}`;
}

export const Route = createFileRoute("/api/public/v1/chat/completions")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      POST: async ({ request }) => {
        if (!authOk(request)) {
          return new Response(JSON.stringify({ error: { message: "Unauthorized" } }), {
            status: 401, headers: { "Content-Type": "application/json", ...CORS },
          });
        }
        const body = await request.json().catch(() => null);
        if (!body || !Array.isArray(body.messages)) {
          return new Response(JSON.stringify({ error: { message: "Invalid request: messages required" } }), {
            status: 400, headers: { "Content-Type": "application/json", ...CORS },
          });
        }
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { runGateway } = await import("@/lib/nexus/gateway");
        const result = await runGateway(supabaseAdmin, {
          model: body.model,
          messages: body.messages,
          temperature: body.temperature,
          max_tokens: body.max_tokens,
        });
        if (!result.ok) {
          return new Response(JSON.stringify({
            error: { message: result.error, attempts: result.attempts, tried: result.tried },
          }), { status: 502, headers: { "Content-Type": "application/json", ...CORS } });
        }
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
        return new Response(JSON.stringify(openaiResp), {
          headers: { "Content-Type": "application/json", ...CORS },
        });
      },
    },
  },
});
