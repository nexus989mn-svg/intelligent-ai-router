// Public mission endpoint para n8n.
// POST /api/public/v1/missions  { objective, defaultTool? } → cria missão planejada.
// GET  /api/public/v1/missions?id=...                       → consulta missão + steps.
// Header: Authorization: Bearer <NEXUS_GATEWAY_TOKEN>
import { createFileRoute } from "@tanstack/react-router";
import { createMission } from "@/lib/nexus/engines/mission-engine";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function authOk(req: Request) {
  const token = process.env.NEXUS_GATEWAY_TOKEN;
  // V42: fechado quando a chave de proteção não está configurada (antes liberava tudo)
  if (!token || token.length < 16) return false;
  return (req.headers.get("authorization") || "") === `Bearer ${token}`;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...CORS },
  });
}

export const Route = createFileRoute("/api/public/v1/missions")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),

      GET: async ({ request }) => {
        if (!authOk(request)) return json({ error: "Unauthorized" }, 401);
        const url = new URL(request.url);
        const id = url.searchParams.get("id");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        if (id) {
          const { data: m } = await supabaseAdmin
            .from("nexus_missions")
            .select("*")
            .eq("id", id)
            .maybeSingle();
          if (!m) return json({ error: "not_found" }, 404);
          const { data: steps } = await supabaseAdmin
            .from("nexus_mission_steps")
            .select("*")
            .eq("mission_id", id)
            .order("step_order", { ascending: true });
          return json({ mission: m, steps: steps ?? [] });
        }
        const { data } = await supabaseAdmin
          .from("nexus_missions")
          .select("id, objective, status, created_at, finished_at")
          .order("created_at", { ascending: false })
          .limit(50);
        return json({ missions: data ?? [] });
      },

      POST: async ({ request }) => {
        {
          const { rateLimit } = await import("@/lib/nexus/security.server");
          const limited = rateLimit(request, "v1/missions");
          if (limited) return limited;
        }
        if (!authOk(request)) return json({ error: "Unauthorized" }, 401);
        const body = (await request.json().catch(() => null)) as any;
        const objective = (body?.objective ?? "").toString().trim();
        if (!objective) return json({ error: "objective required" }, 400);
        if (objective.length > 2000) return json({ error: "objective too long" }, 400);

        const planned = createMission(objective, { defaultTool: body?.defaultTool });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: m, error } = await supabaseAdmin
          .from("nexus_missions")
          .insert({
            objective: planned.objective,
            status: planned.status,
            plan: planned.plan as any,
            context: (planned.context ?? {}) as any,
          })
          .select("id, objective, status, plan, created_at")
          .single();
        if (error) return json({ error: error.message }, 500);

        const rows = planned.plan.map((s) => ({
          mission_id: m.id,
          step_order: s.order,
          type: s.type,
          tool: s.tool ?? null,
          status: s.status,
          input: (s.input ?? {}) as any,
        }));
        if (rows.length) await supabaseAdmin.from("nexus_mission_steps").insert(rows as any);

        return json({ mission: m, steps: rows.length });
      },
    },
  },
});
