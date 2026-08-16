// Geração de vídeo (Media Queue).
// POST /api/public/v1/videos/generations
import { createFileRoute } from "@tanstack/react-router";
import { handleMediaRequest } from "./media/generations";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, Accept, Origin",
  "Access-Control-Max-Age": "86400",
};

export const Route = createFileRoute("/api/public/v1/videos/generations")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      POST: async ({ request }) => handleMediaRequest(request, "video"),
    },
  },
});
