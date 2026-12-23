// OpenAI-compatible models listing for Bolt DIY and other clients.
// GET /api/public/v1/models
// Optional header: Authorization: Bearer <NEXUS_GATEWAY_TOKEN>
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
  const h = req.headers.get("authorization") || "";
  return h === `Bearer ${token}`;
}

export const Route = createFileRoute("/api/public/v1/models")({
  server: {
    handlers: {
      OPTIONS: async () =>
        new Response(null, { status: 204, headers: CORS }),
      GET: async ({ request }) => {
        // V44: chave do membro lista só as IAs da fila DELE (para VS Code, Continue, Cline, n8n…)
        const { memberKeyScope } = await import("@/lib/nexus/member-api.server");
        const keyed = await memberKeyScope(request);
        if (keyed && "error" in keyed)
          return new Response(JSON.stringify({ error: { message: keyed.error.message } }), { status: keyed.error.status, headers: { "Content-Type": "application/json", ...CORS } });
        if (keyed && keyed.access) {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { providersForScope } = await import("@/lib/nexus/gateway");
          const { data: mine } = await providersForScope(supabaseAdmin as any, keyed.access);
          const now = Math.floor(Date.now() / 1000);
          const ids = new Set<string>(["nexus-auto"]);
          const list = [{ id: "nexus-auto", object: "model", created: now, owned_by: "nexus" }];
          for (const p of (mine ?? []) as any[]) {
            const id = p.default_model || p.slug;
            if (!id || ids.has(id)) continue;
            ids.add(id);
            list.push({ id, object: "model", created: now, owned_by: p.slug });
          }
          return new Response(JSON.stringify({ object: "list", data: list }), { headers: { "Content-Type": "application/json", ...CORS } });
        }
        if (!keyed && !authOk(request)) {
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
          .select("slug, name, default_model, enabled, status, secret_name")
          .eq("enabled", true)
          .neq("status", "no_credit");

        const now = Math.floor(Date.now() / 1000);
        const seen = new Set<string>();
        const models: any[] = [];
        const eligible = !error && data
          ? data.filter((p) => p.default_model && p.secret_name && process.env[p.secret_name])
          : [];

        if (eligible.length > 0) {
          models.push({
            id: "nexus-auto",
            object: "model",
            created: now,
            owned_by: "nexus",
          });
          seen.add("nexus-auto");
          for (const id of ["nexus-code", "nexus-image", "nexus-video", "nexus-voice", "nexus-voice-clone"]) {
            models.push({ id, object: "model", created: now, owned_by: "nexus" });
            seen.add(id);
          }
        }

        if (eligible.length > 0) {
          for (const p of eligible) {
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
