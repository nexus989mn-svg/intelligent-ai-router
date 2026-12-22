// Callback público chamado pelo Nexus Runner ao atualizar status/logs de uma ação.
// Autenticado por Bearer NEXUS_RUNNER_TOKEN (mesmo token do runner).
import { createFileRoute } from "@tanstack/react-router";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function authOk(req: Request) {
  const token = process.env.NEXUS_RUNNER_TOKEN;
  // V42: fechado quando a chave de proteção não está configurada (antes liberava tudo)
  if (!token || token.length < 16) return false;
  return req.headers.get("authorization") === `Bearer ${token}`;
}

function json(data: unknown, init?: ResponseInit) {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: { "Content-Type": "application/json", ...CORS, ...(init?.headers || {}) },
  });
}

export const Route = createFileRoute("/api/public/v1/bolt/actions/$id/$op")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      POST: async ({ request, params }) => {
        {
          const { rateLimit } = await import("@/lib/nexus/security.server");
          const limited = rateLimit(request, "v1/bolt/actions.$id.$op");
          if (limited) return limited;
        }
        if (!authOk(request)) return json({ error: "unauthorized" }, { status: 401 });
        const body = await request.json().catch(() => ({}) as any);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const actionId = params.id;
        const op = params.op;

        if (op === "status") {
          const patch: Record<string, unknown> = {};
          if (body.status) patch.status = body.status;
          if (body.result !== undefined) patch.result = body.result;
          if (body.error) patch.error = String(body.error).slice(0, 2000);
          if (body.started_at) patch.started_at = body.started_at;
          if (body.finished_at) patch.finished_at = body.finished_at;
          const { error } = await supabaseAdmin
            .from("bolt_actions")
            .update(patch as any)
            .eq("id", actionId);
          if (error) return json({ error: error.message }, { status: 500 });
          return json({ ok: true });
        }

        if (op === "log") {
          const { error } = await supabaseAdmin.from("bolt_action_logs").insert({
            action_id: actionId,
            stream: body.stream || "stdout",
            chunk: String(body.chunk ?? "").slice(0, 20_000),
            seq: Number(body.seq ?? 0),
          });
          if (error) return json({ error: error.message }, { status: 500 });
          return json({ ok: true });
        }

        return json({ error: `op desconhecido: ${op}` }, { status: 400 });
      },
    },
  },
});
