// OpenAI-compatible public gateway endpoint for n8n / HTTP Request nodes.
// POST /api/public/v1/chat/completions
// Header: Authorization: Bearer <NEXUS_GATEWAY_TOKEN>
import { createFileRoute } from "@tanstack/react-router";
import {
  chatBodySchema,
  hasToolContext,
  type ToolCall,
  type Usage,
} from "@/lib/nexus/tool-calling";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, Accept, Origin",
  "Access-Control-Max-Age": "86400",
};

function authOk(req: Request) {
  const token = process.env.NEXUS_GATEWAY_TOKEN;
  // V42: fechado quando a chave de proteção não está configurada (antes liberava tudo)
  if (!token || token.length < 16) return false;
  const h = req.headers.get("authorization") || "";
  return h === `Bearer ${token}`;
}

/** Pentest com IA (Strix) no GitHub: usa a chave "<id do pedido>.<token do pedido>", que só vale enquanto ele roda. */
async function jobKeyOk(req: Request) {
  const m = /^Bearer ([0-9a-f-]{36})\.([0-9a-f]{48})$/i.exec(req.headers.get("authorization") || "");
  if (!m) return false;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: job } = await (supabaseAdmin as any).from("mq_jobs").select("status, meta").eq("id", m[1]).eq("kind", "sec_deep").maybeSingle();
  if (!job?.meta?.ai_attack) return false;
  const { jobTokenOk } = await import("@/routes/api/public/film/job");
  return jobTokenOk(`Bearer ${m[2]}`, job);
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
  toolCalls?: ToolCall[];
  finishReason?: string;
  usage?: Usage;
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
      choices: [
        {
          index: 0,
          delta: {
            ...(result.text ? { content: result.text } : {}),
            ...(result.toolCalls?.length
              ? { tool_calls: result.toolCalls.map((call, index) => ({ ...call, index })) }
              : {}),
          },
          finish_reason: null,
        },
      ],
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
      choices: [
        {
          index: 0,
          delta: {},
          finish_reason: result.toolCalls?.length ? "tool_calls" : (result.finishReason ?? "stop"),
        },
      ],
      usage: result.usage ?? { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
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
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      ...CORS,
    },
  });
}

export const Route = createFileRoute("/api/public/v1/chat/completions")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      POST: async ({ request }) => {
        {
          const { rateLimit } = await import("@/lib/nexus/security.server");
          const limited = rateLimit(request, "v1/chat.completions");
          if (limited) return limited;
        }
        // V42: chave de API por pessoa (nxk_…): membro com "IAs por API" usa só as IAs dele
        const keyed = await personalKeyScope(request);
        if (keyed && "error" in keyed) return keyed.error;
        const { runWithGatewayAccess } = await import("@/lib/nexus/access.server");
        return runWithGatewayAccess(keyed ? keyed.access : null, () => handlePost(request, Boolean(keyed)));
      },
    },
  },
});

async function personalKeyScope(request: Request): Promise<null | { error: Response } | { access: import("@/lib/nexus/access.server").GatewayAccess | null }> {
  if (!/^Bearer\s+nxk_/.test(request.headers.get("authorization") ?? "")) return null;
  const { apiAuth } = await import("@/lib/nexus/api/keys.server");
  const caller = await apiAuth(request, "chat");
  if (caller instanceof Response) return { error: caller };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { gatewayAccessForOwner } = await import("@/lib/nexus/access.server");
  const own = await gatewayAccessForOwner(supabaseAdmin as any, caller.ownerId ?? null);
  if (own.isAdmin) return { access: null };
  if (!own.member?.active || !own.member.features.includes("api"))
    return { error: json({ error: { message: "API não liberada para esta conta." } }, { status: 403 }) };
  return { access: own.access };
}

async function handlePost(request: Request, preAuthed: boolean) {
      {
        if (!preAuthed && !authOk(request) && !(await jobKeyOk(request))) {
          return json({ error: { message: "Unauthorized" } }, { status: 401 });
        }
        const body = await request.json().catch(() => null);
        if (!body || !Array.isArray(body.messages)) {
          return json(
            { error: { message: "Invalid request: messages required" } },
            { status: 400 },
          );
        }
        const validated = chatBodySchema.safeParse(body);
        if (!validated.success)
          return json(
            {
              error: {
                message: "Invalid chat/tool request",
                details: validated.error.issues.map((i) => ({ path: i.path, message: i.message })),
              },
            },
            { status: 400 },
          );
        // Validate without replacing the original objects: schema extensions/signatures survive.
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        // Identificação do chamador: n8n → fila principal; Bolt DLY / projeto grande → Project Queue.
        const { routeDecision, detectMediaModel } = await import("@/lib/nexus/caller");

        // Modelos virtuais de mídia → Media Queue / Voice Queue.
        const mediaKind = detectMediaModel(body.model);
        if (mediaKind && hasToolContext(body))
          return json(
            { error: { message: "Media models do not support function tools" } },
            { status: 400 },
          );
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
              return json(
                { error: { message: "voice_id (voz clonada) obrigatório" } },
                { status: 400 },
              );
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
          const normalized = hasToolContext(body)
            ? body.messages
            : body.messages.map((m: any) => ({
                role:
                  m.role === "assistant" ? "assistant" : m.role === "system" ? "system" : "user",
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
            tools: body.tools,
            tool_choice: body.tool_choice,
            temperature: body.temperature,
            maxTokens: body.max_tokens ?? body.max_completion_tokens,
            source: decision.caller === "bolt" ? "bolt" : "api",
          });
          if (!sr.ok) {
            return json(
              {
                error: { message: sr.error ?? "Project Queue falhou", type: "smart_routing_error" },
              },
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
              toolCalls: sr.toolCalls,
              finishReason: sr.finishReason,
              usage: sr.usage,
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
                message: {
                  role: "assistant",
                  content: sr.text || (sr.toolCalls?.length ? null : ""),
                  ...(sr.toolCalls?.length ? { tool_calls: sr.toolCalls } : {}),
                },
                finish_reason: sr.toolCalls?.length ? "tool_calls" : (sr.finishReason ?? "stop"),
              },
            ],
            usage: sr.usage ?? {
              prompt_tokens: 0,
              completion_tokens: sr.estTokens ?? 0,
              total_tokens: sr.estTokens ?? 0,
            },
            nexus: meta,
          });
        }

        const { runGateway, runGatewayStream } = await import("@/lib/nexus/gateway");

        // Skills só quando o app pede explicitamente: apps existentes não mudam.
        // Agentes da CODFAX (cabeçalho X-Nexus-Agente) recebem sempre as skills marcadas para eles.
        {
          const { wantsApiSkills, withApiSkills, markSkillsUsed } = await import("@/lib/nexus/skills.server");
          const { agentFromHeader } = await import("@/lib/nexus/codfax-agents");
          const agent = agentFromHeader(request.headers.get("x-nexus-agente"));
          if (agent || wantsApiSkills(request, body)) {
            const r = await withApiSkills(supabaseAdmin, body.messages, { agent });
            body.messages = r.messages;
            if (r.used.length) void markSkillsUsed(supabaseAdmin, r.used);
          }
        }

        // Streaming real: as palavras chegam conforme o provedor gera (sem tools).
        if (body.stream === true && !hasToolContext(body)) {
          const live = await runGatewayStream(supabaseAdmin, {
            model: body.model,
            messages: body.messages,
            temperature: body.temperature,
            max_tokens: body.max_tokens ?? body.max_completion_tokens,
          });
          if (!live.ok) {
            const status = live.error.startsWith("Model not available") ? 400 : 502;
            return json(
              { error: { message: live.error, attempts: live.attempts, tried: live.tried } },
              { status },
            );
          }
          return new Response(live.stream, {
            headers: {
              "Content-Type": "text/event-stream",
              "Cache-Control": "no-cache",
              Connection: "keep-alive",
              "X-Nexus-Provider": live.provider_slug,
              "X-Nexus-Attempts": String(live.attempts),
              ...CORS,
            },
          });
        }

        const result = await runGateway(supabaseAdmin, {
          model: body.model,
          messages: body.messages,
          tools: body.tools,
          tool_choice: body.tool_choice,
          temperature: body.temperature,
          max_tokens: body.max_tokens ?? body.max_completion_tokens,
        });
        if (!result.ok) {
          const status = result.error.startsWith("Model not available") ? 400 : 502;
          return json(
            {
              error: { message: result.error, attempts: result.attempts, tried: result.tried },
            },
            { status },
          );
        }
        if (body.stream === true) return streamCompletion(result);
        const openaiResp = {
          id: `nexus-${Date.now()}`,
          object: "chat.completion",
          created: Math.floor(Date.now() / 1000),
          model: result.model,
          choices: [
            {
              index: 0,
              message: {
                role: "assistant",
                content: result.text || (result.toolCalls?.length ? null : ""),
                ...(result.toolCalls?.length ? { tool_calls: result.toolCalls } : {}),
              },
              finish_reason: result.toolCalls?.length
                ? "tool_calls"
                : (result.finishReason ?? "stop"),
            },
          ],
          usage: result.usage ?? {
            prompt_tokens: 0,
            completion_tokens: result.est_tokens,
            total_tokens: result.est_tokens,
          },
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
      }
}
