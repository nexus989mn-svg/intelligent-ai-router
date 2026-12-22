// Media Queue — lista de modelos gratuitos por modalidade + status da fila circular.
// GET /api/public/v1/media/models
import { createFileRoute } from "@tanstack/react-router";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, Accept, Origin",
  "Access-Control-Max-Age": "86400",
};

function authOk(req: Request) {
  const token = process.env.NEXUS_GATEWAY_TOKEN;
  // V42: fechado quando a chave de proteção não está configurada (antes liberava tudo)
  if (!token || token.length < 16) return false;
  return (req.headers.get("authorization") || "") === `Bearer ${token}`;
}

export const Route = createFileRoute("/api/public/v1/media/models")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      GET: async ({ request }) => {
        if (!authOk(request))
          return new Response(JSON.stringify({ error: { message: "Unauthorized" } }), {
            status: 401,
            headers: { "Content-Type": "application/json", ...CORS },
          });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { MEDIA_MODELS } = await import("@/lib/nexus/media/catalog");
        const { loadMediaRotation, rotationView } = await import("@/lib/nexus/media/rotation");
        const media = rotationView(await loadMediaRotation(supabaseAdmin, "media"));
        const voice = rotationView(await loadMediaRotation(supabaseAdmin, "voice"));
        const now = Math.floor(Date.now() / 1000);
        return new Response(
          JSON.stringify({
            object: "list",
            data: [
              { id: "nexus-image", object: "model", created: now, owned_by: "nexus-media-queue" },
              { id: "nexus-video", object: "model", created: now, owned_by: "nexus-media-queue" },
              { id: "nexus-tts", object: "model", created: now, owned_by: "nexus-voice-queue" },
              { id: "nexus-voice-clone", object: "model", created: now, owned_by: "nexus-voice-queue" },
            ],
            catalog: MEDIA_MODELS,
            queues: { media, voice },
          }),
          { headers: { "Content-Type": "application/json", ...CORS } },
        );
      },
    },
  },
});
