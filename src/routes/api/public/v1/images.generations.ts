// Compatibilidade OpenAI para geração de imagem (nós OpenAI do n8n).
// POST /api/public/v1/images/generations → Media Queue (fila circular de imagem)
import { createFileRoute } from "@tanstack/react-router";
import { handleMediaRequest } from "./media/generations";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, Accept, Origin",
  "Access-Control-Max-Age": "86400",
};

export const Route = createFileRoute("/api/public/v1/images/generations")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      POST: async ({ request }) => handleMediaRequest(request, "image"),
    },
  },
});
