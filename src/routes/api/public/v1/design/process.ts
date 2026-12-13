// Nexus Design — processa a fila (chamável pelo n8n em intervalo).
// POST /api/public/v1/design/process
import { createFileRoute } from "@tanstack/react-router";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Accept",
};

function json(data: unknown, init?: ResponseInit) {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: { "Content-Type": "application/json", ...CORS, ...(init?.headers || {}) },
  });
}

export const Route = createFileRoute("/api/public/v1/design/process")({
  server: {
    handlers: {
      OPTIONS: () => new Response(null, { status: 204, headers: CORS }),
      POST: async ({ request }) => {
        {
          const { rateLimit } = await import("@/lib/nexus/security.server");
          const limited = rateLimit(request, "v1/design/process");
          if (limited) return limited;
        }
        const token = process.env["NEXUS_GATEWAY_TOKEN"];
        if (!token)
          return json(
            { error: { message: "NEXUS_GATEWAY_TOKEN não configurado" } },
            { status: 503 },
          );
        const h = request.headers.get("authorization") || "";
        if (h !== `Bearer ${token}` && request.headers.get("x-api-key") !== token)
          return json({ error: { message: "Unauthorized" } }, { status: 401 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { processDesignQueue } = await import("@/lib/nexus/design/runner.server");
        const out = await processDesignQueue(supabaseAdmin);
        return json(out);
      },
    },
  },
});
