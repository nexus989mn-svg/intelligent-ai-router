// TTS / clone de voz (fila de voz). Compatível com nós HTTP do n8n.
// POST /api/public/v1/audio/speech
// body: { input | text, voice?, voice_id?, language?, clone?: true }
// Assíncrono (voz clonada mais fiel, OmniVoice): + callback_url (ex.: resumeUrl de um nó Wait do n8n).
//   Responde 202 { id } na hora e, quando o áudio fica pronto, faz POST no callback_url com
//   { id, status: "succeeded", audio_url, mime, voice_id, text } (ou status "failed" + error).
import { createFileRoute } from "@tanstack/react-router";
import { handleMediaRequest } from "./media/generations";
import { bearerCredentialOk } from "@/lib/nexus/http-auth";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, Accept, Origin",
  "Access-Control-Max-Age": "86400",
};

export const Route = createFileRoute("/api/public/v1/audio/speech")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      POST: async ({ request }) => {
        {
          const { rateLimit } = await import("@/lib/nexus/security.server");
          const limited = rateLimit(request, "v1/audio.speech");
          if (limited) return limited;
        }
        const raw = await request.text();
        let body: any = {};
        try {
          body = raw ? JSON.parse(raw) : {};
        } catch {
          /* tratado abaixo */
        }

        // Token próprio por voz: Authorization: Bearer <api_token da voz>.
        // Quando bate, a voz clonada é usada automaticamente.
        const bearer = (request.headers.get("authorization") || "")
          .replace(/^Bearer\s+/i, "")
          .trim();
        let headers = request.headers;
        if (bearer && bearer !== process.env.NEXUS_GATEWAY_TOKEN) {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: voice } = await supabaseAdmin
            .from("mq_voices")
            .select("id")
            .eq("api_token", bearer)
            .maybeSingle();
          if (voice) {
            body = { ...body, voice_id: voice.id, clone: true };
            const h = new Headers(request.headers);
            if (process.env.NEXUS_GATEWAY_TOKEN)
              h.set("authorization", `Bearer ${process.env.NEXUS_GATEWAY_TOKEN}`);
            headers = h;
          }
        }

        // Voz clonada com entrega depois (sem esperar e sem aviso no meio)
        if (body?.callback_url) {
          const { safeCallbackUrl, createGhJob } = await import("@/lib/nexus/gh-jobs.server");
          const callback = safeCallbackUrl(body.callback_url);
          const authOk = bearerCredentialOk(headers, process.env["NEXUS_GATEWAY_TOKEN"]);
          const text = String(body.input ?? body.text ?? "").trim();
          if (!authOk) return Response.json({ error: "unauthorized" }, { status: 401, headers: CORS });
          if (!callback) return Response.json({ error: "callback_url inválido" }, { status: 400, headers: CORS });
          if (!body.voice_id || !text) return Response.json({ error: "voice_id e input são obrigatórios" }, { status: 400, headers: CORS });
          if (text.length > 3000) return Response.json({ error: "texto muito longo (máx. 3000)" }, { status: 400, headers: CORS });
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: voice } = await (supabaseAdmin as any).from("mq_voices").select("id, name, sample_url").eq("id", body.voice_id).maybeSingle();
          if (!voice?.sample_url) return Response.json({ error: "voz não encontrada" }, { status: 404, headers: CORS });
          try {
            const engine = body.engine === "pt" ? "pt" : "base";
            const job = await createGhJob(supabaseAdmin as any, {
              kind: "voice_gh",
              prompt: text,
              model: engine === "pt" ? "omnivoice-brpt" : "omnivoice",
              source: "api",
              workflow: "nexus-voice.yml",
              meta: {
                voice_id: voice.id,
                voice_name: voice.name,
                ref_url: voice.sample_url,
                language: String(body.language ?? "pt").slice(0, 10),
                engine,
                ref_text: "",
                clean: true,
                callback_url: callback,
              },
            });
            return Response.json({ id: job.id, status: "queued" }, { status: 202, headers: CORS });
          } catch (e: any) {
            return Response.json({ error: String(e?.message ?? e).slice(0, 300) }, { status: 502, headers: CORS });
          }
        }

        const wantsClone =
          body?.clone === true ||
          Boolean(body?.voice_id) ||
          Boolean(body?.sample_url) ||
          String(body?.model ?? "").includes("clone");
        const clone = new Request(request.url, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
        });
        return handleMediaRequest(clone, wantsClone ? "voice_clone" : "tts");
      },
    },
  },
});
