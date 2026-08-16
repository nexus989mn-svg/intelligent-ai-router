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
        const raw = await request.text();
        let body: any = {};
        try {
          body = raw ? JSON.parse(raw) : {};
        } catch {
          /* tratado abaixo */
        }
        const wantsClone =
          body?.clone === true ||
          Boolean(body?.voice_id) ||
          Boolean(body?.sample_url) ||
          String(body?.model ?? "").includes("clone");
        const clone = new Request(request.url, {
          method: "POST",
          headers: request.headers,
          body: raw,
        });
        return handleMediaRequest(clone, wantsClone ? "voice_clone" : "tts");
      },
    },
  },
});
