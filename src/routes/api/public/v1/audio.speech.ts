// TTS / clone de voz (fila de voz). Compatível com nós HTTP do n8n.
// POST /api/public/v1/audio/speech
// body: { input | text, voice?, voice_id?, language?, clone?: true }
import { createFileRoute } from "@tanstack/react-router";
import { handleMediaRequest } from "./media/generations";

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
