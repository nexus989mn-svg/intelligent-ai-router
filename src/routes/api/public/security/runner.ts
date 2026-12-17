// Runner do Strix (Security Lab): roda na máquina do admin com Docker.
//   GET  /api/public/security/runner  → pega o próximo pentest da fila (ou 204)
//   POST /api/public/security/runner  → { id, ok, exitCode, report, log } devolve o resultado
// Autenticação: Authorization: Bearer <NEXUS_RUNNER_TOKEN>
import { createFileRoute } from "@tanstack/react-router";

function authorized(req: Request) {
  const token = process.env.NEXUS_RUNNER_TOKEN;
  return Boolean(token) && req.headers.get("authorization") === `Bearer ${token}`;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export const Route = createFileRoute("/api/public/security/runner")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!authorized(request)) return json({ error: "unauthorized" }, 401);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const admin = supabaseAdmin as any;
        const { data: job } = await admin
          .from("nexus_security_audits")
          .select("id, target, strix_mode")
          .eq("kind", "strix")
          .eq("strix_status", "na_fila")
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();
        if (!job) return new Response(null, { status: 204 });
        // Marca como "rodando" só se ainda estiver na fila (evita dois runners no mesmo job).
        const { data: claimed } = await admin
          .from("nexus_security_audits")
          .update({ strix_status: "rodando", status: "rodando" })
          .eq("id", job.id)
          .eq("strix_status", "na_fila")
          .select("id")
          .maybeSingle();
        if (!claimed) return new Response(null, { status: 204 });
        return json({ id: job.id, target: job.target, mode: job.strix_mode ?? "quick" });
      },
      POST: async ({ request }) => {
        if (!authorized(request)) return json({ error: "unauthorized" }, 401);
        const body: any = await request.json().catch(() => null);
        if (!body?.id) return json({ error: "id obrigatório" }, 400);
        const exitCode = Number(body.exitCode);
        // Strix: 0 = sem achados, 2 = encontrou vulnerabilidades, 1 = erro.
        const ok = exitCode === 0 || exitCode === 2;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = await (supabaseAdmin as any)
          .from("nexus_security_audits")
          .update({
            strix_status: ok ? "concluido" : "falhou",
            status: ok ? "concluido" : "falhou",
            strix_report: String(body.report ?? "").slice(0, 400_000),
            strix_log: String(body.log ?? "").slice(-20_000),
            summary: { exitCode, vulnerable: exitCode === 2 },
            finished_at: new Date().toISOString(),
          })
          .eq("id", body.id)
          .eq("kind", "strix");
        if (error) return json({ error: error.message }, 500);
        return json({ ok: true });
      },
    },
  },
});
