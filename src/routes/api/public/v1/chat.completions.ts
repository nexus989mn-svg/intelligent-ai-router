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

        // Identificação do chamador: n8n → fila principal; Bolt DLY / projeto grande → Project Queue.
        const { routeDecision, detectMediaModel } = await import("@/lib/nexus/caller");

        // Modelos virtuais de mídia → Media Queue / Voice Queue.
        const mediaKind = detectMediaModel(body.model);
        if (mediaKind) {
          const { runMedia } = await import("@/lib/nexus/media/router");
          const text = (Array.isArray(body.messages) ? body.messages : [])
            .filter((m: any) => m.role !== "system")
            .map((m: any) =>
              typeof m.content === "string"
                ? m.content
                : Array.isArray(m.content)
                  ? m.content.map((c: any) => c?.text ?? "").join("\n")
                  : String(m.content ?? ""),
            )
            .join("\n\n")
            .trim();
          if (!text) {
            return json({ error: { message: "prompt/text obrigatório" } }, { status: 400 });
          }
          let sampleUrl: string | undefined;
          if (mediaKind === "voice_clone") {
            const voiceId = body.voice_id ?? body.voice;
            if (!voiceId) {
              return json({ error: { message: "voice_id (voz clonada) obrigatório" } }, { status: 400 });
            }
            const { data: v } = await supabaseAdmin
              .from("mq_voices")
              .select("sample_url")
              .or(`id.eq.${voiceId},name.eq.${voiceId}`)
              .maybeSingle();
            if (!v?.sample_url) {
              return json({ error: { message: "Voz clonada não encontrada" } }, { status: 404 });
            }
            sampleUrl = v.sample_url;
          }
          const mr = await runMedia(supabaseAdmin, {
            kind: mediaKind,
            prompt: mediaKind === "image" || mediaKind === "video" ? text : undefined,
            text,
            voice: typeof body.voice === "string" ? body.voice : undefined,
            language: body.language ?? body.lang,
            sampleUrl,
            seconds: body.seconds ?? body.duration,
            width: body.width,
            height: body.height,
            source: "api",
          });
          if (!mr.ok) {
            return json(
              { error: { message: mr.error, tried: mr.tried, attempts: mr.attempts } },
              { status: 502 },
            );
          }
          const mediaMeta = {
            queue: mr.queue === "media" ? "media-queue" : "voice-queue",
            job_id: mr.jobId,
            kind: mr.kind,
            url: mr.url,
            mime: mr.mime,
            model: mr.model,
            provider: mr.provider,
            attempts: mr.attempts,
            fallbacks: mr.fallbacks,
            latency_ms: mr.latencyMs,
          };
          if (body.stream === true) {
            return streamCompletion({
              text: mr.url ?? "",
              model: String(body.model),
              provider_slug: mr.provider ?? "media-queue",
              provider_name: mr.provider ?? "Media Queue",
              attempts: mr.attempts,
              latency_ms: mr.latencyMs ?? 0,
            });
          }
          return json({
            id: `mediacmpl-${mr.jobId}`,
            object: "chat.completion",
            created: Math.floor(Date.now() / 1000),
            model: String(body.model),
            choices: [
              {
                index: 0,
                message: { role: "assistant", content: mr.url ?? "" },
                finish_reason: "stop",
              },
            ],
            usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
            nexus: mediaMeta,
          });
        }

        const decision = routeDecision(request, body);
        if (decision.useProjectQueue) {
          const { runSmartRouting } = await import("@/lib/nexus/smart/router");
          const normalized = body.messages.map((m: any) => ({
            role: m.role === "assistant" ? "assistant" : m.role === "system" ? "system" : "user",
            content:
              typeof m.content === "string"
                ? m.content
                : Array.isArray(m.content)
                  ? m.content.map((c: any) => c?.text ?? "").join("\n")
                  : String(m.content ?? ""),
          }));
          const prompt = normalized
            .filter((m: any) => m.role !== "system")
            .map((m: any) => m.content)
            .join("\n\n")
            .trim();
          const sr = await runSmartRouting(supabaseAdmin, {
            prompt: prompt || normalized.map((m: any) => m.content).join("\n"),
            messages: normalized,
            temperature: body.temperature,
            maxTokens: body.max_tokens ?? body.max_completion_tokens,
            source: decision.caller === "bolt" ? "bolt" : "api",
          });
          if (!sr.ok) {
            return json(
              { error: { message: sr.error ?? "Project Queue falhou", type: "smart_routing_error" } },
              { status: 502 },
            );
          }
          const meta = {
            queue: "project-queue",
            caller: decision.caller,
            route_reason: decision.reason,
            routed_model: sr.model,
            provider: sr.provider,
            task_kind: sr.taskKind,
            task_size: sr.taskSize,
            attempts: sr.attempts,
            fallbacks: sr.fallbacks,
            cached: sr.cached,
            latency_ms: sr.latencyMs,
          };
          if (body.stream === true) {
            return streamCompletion({
              text: sr.text ?? "",
              model: "nexus-code",
              provider_slug: sr.provider ?? "project-queue",
              provider_name: sr.providerName ?? "Project Queue",
              attempts: sr.attempts,
              latency_ms: sr.latencyMs ?? 0,
            });
          }
          return json({
            id: `smartcmpl-${sr.jobId}`,
            object: "chat.completion",
            created: Math.floor(Date.now() / 1000),
            model: "nexus-code",
            choices: [
              {
                index: 0,
                message: { role: "assistant", content: sr.text },
                finish_reason: "stop",
              },
            ],
            usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: sr.estTokens ?? 0 },
            nexus: meta,
          });
        }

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
            queue: "main",
            caller: decision.caller,
            route_reason: decision.reason,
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
