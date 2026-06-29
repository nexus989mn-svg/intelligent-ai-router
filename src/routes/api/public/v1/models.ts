// OpenAI-compatible models listing for Bolt DIY and other clients.
// GET /api/public/v1/models
// Optional header: Authorization: Bearer <NEXUS_GATEWAY_TOKEN>
import { createFileRoute } from "@tanstack/react-router";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function authOk(req: Request) {
  const token = process.env.NEXUS_GATEWAY_TOKEN;
  if (!token) return true;
  const h = req.headers.get("authorization") || "";
  return h === `Bearer ${token}`;
}

export const Route = createFileRoute("/api/public/v1/models")({
  server: {
    handlers: {
      OPTIONS: async () =>
        new Response(null, { status: 204, headers: CORS }),
      GET: async ({ request }) => {
        if (!authOk(request)) {
          return new Response(
            JSON.stringify({ error: { message: "Unauthorized" } }),
            { status: 401, headers: { "Content-Type": "application/json", ...CORS } },
          );
        }
        const { supabaseAdmin } = await import(
          "@/integrations/supabase/client.server"
        );
        const { data, error } = await supabaseAdmin
          .from("providers")
          .select("slug, name, default_model, enabled, status")
          .eq("enabled", true)
          .in("status", ["active", "no_credit"]);

        const now = Math.floor(Date.now() / 1000);
        const seen = new Set<string>();
        const models: any[] = [
          // Modelo virtual roteado pelo gateway (escolhe melhor provedor automaticamente).
          {
            id: "nexus-auto",
            object: "model",
            created: now,
            owned_by: "nexus",
          },
        ];
        seen.add("nexus-auto");

        if (!error && data) {
          for (const p of data) {
            const id = p.default_model || p.slug;
            if (!id || seen.has(id)) continue;
            seen.add(id);
            models.push({
              id,
              object: "model",
              created: now,
              owned_by: p.slug,
            });
          }
        }

        return new Response(
          JSON.stringify({ object: "list", data: models }),
          { headers: { "Content-Type": "application/json", ...CORS } },
        );
      },
    },
  },
});
