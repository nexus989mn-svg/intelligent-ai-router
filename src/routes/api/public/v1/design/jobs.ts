// Nexus Design — API pública para o n8n.
// POST /api/public/v1/design/jobs   → cria pedido (sync=true entrega na hora)
// GET  /api/public/v1/design/jobs?id=...&client_ref=...&limit=  → consulta
import { createFileRoute } from "@tanstack/react-router";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, Accept, Origin",
  "Access-Control-Max-Age": "86400",
};

function json(data: unknown, init?: ResponseInit) {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: { "Content-Type": "application/json", ...CORS, ...(init?.headers || {}) },
  });
}

function authOk(req: Request) {
  const token = process.env["NEXUS_GATEWAY_TOKEN"];
  if (!token) return true;
  const header = req.headers.get("authorization") || "";
  return header === `Bearer ${token}` || req.headers.get("x-api-key") === token;
}

function companyInput(body: any) {
  return body.company_id ?? body.companyId ?? body.company_slug ?? body.companySlug ?? body.tenant_id ?? body.tenantId;
}

const KINDS = ["catalog", "menu", "logo", "brand_identity", "social_post", "flyer", "video"];

export const Route = createFileRoute("/api/public/v1/design/jobs")({
  server: {
    handlers: {
      OPTIONS: () => new Response(null, { status: 204, headers: CORS }),

      POST: async ({ request }) => {
        if (!authOk(request)) return json({ error: { message: "Unauthorized" } }, { status: 401 });
        const body = (await request.json().catch(() => null)) as any;
        if (!body) return json({ error: { message: "JSON inválido" } }, { status: 400 });

        const brief = String(body.brief ?? body.prompt ?? body.request ?? "").trim();
        if (!brief) return json({ error: { message: "brief obrigatório" } }, { status: 400 });
        if (brief.length > 8000)
          return json({ error: { message: "brief excede 8000 caracteres" } }, { status: 400 });
        if (body.callback_url) {
          try {
            const callback = new URL(String(body.callback_url));
            if (callback.protocol !== "https:") throw new Error("protocol");
          } catch {
            return json({ error: { message: "callback_url deve ser uma URL HTTPS válida" } }, { status: 400 });
          }
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { parseBrief } = await import("@/lib/nexus/design/brief");
        const spec = parseBrief(brief, body);
        if (body.kind && !KINDS.includes(String(body.kind)))
          return json({ error: { message: `kind inválido (use ${KINDS.join(", ")})` } }, { status: 400 });

        let companyId: string | null = null;
        const company = companyInput(body);
        if (company) {
          const value = String(company).trim();
          const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
          let query = supabaseAdmin.from("executor_companies").select("id, enabled, name, slug");
          query = isUuid ? query.eq("id", value) : query.or(`slug.eq.${value},name.eq.${value}`);
          const { data: matches } = await query.limit(2);
          if (!matches?.length) return json({ error: { message: "company_not_found" } }, { status: 404 });
          if (matches.length > 1) return json({ error: { message: "company_ambiguous" } }, { status: 409 });
          const comp = matches[0];
          if (comp.enabled === false)
            return json({ error: { message: "company_disabled" } }, { status: 409 });
          companyId = comp.id;
        }

        const { data: job, error } = await supabaseAdmin
          .from("design_jobs")
          .insert({
            brief,
            kind: spec.kind,
            niche: spec.niche,
            company_id: companyId,
            client_ref: body.client_ref ?? body.customer_id ?? null,
            conversation_id: body.conversation_id ?? body.conversationId ?? null,
            spec: { ...spec, ...(body.spec ?? {}) } as any,
            priority: Math.min(9, Math.max(1, Number(body.priority ?? 5))),
            callback_url: body.callback_url ?? null,
            intercept: body.intercept === true,
            source: "n8n",
          })
          .select("id, status, kind, client_ref, company_id, created_at")
          .single();
        if (error) return json({ error: { message: error.message } }, { status: 500 });

        const sync = body.sync === true || body.wait === true;
        if (!sync) {
          const { processDesignQueue } = await import("@/lib/nexus/design/runner.server");
          // dispara a fila; se já estiver cheia, o pedido aguarda a vez
          void processDesignQueue(supabaseAdmin).catch(async (queueError) => {
            const message = queueError instanceof Error ? queueError.message : String(queueError);
            await supabaseAdmin
              .from("design_jobs")
              .update({ error: `Falha ao iniciar a fila: ${message}`.slice(0, 1000) })
              .eq("id", job.id)
              .eq("status", "queued");
          });
          return json({
            job_id: job.id,
            status: "queued",
            kind: job.kind,
            client_ref: job.client_ref,
            company_id: job.company_id,
            received: spec,
            result_url: `${new URL(request.url).origin}/api/public/v1/design/jobs?id=${job.id}`,
          }, { status: 201 });
        }

        const { runDesignJob } = await import("@/lib/nexus/design/runner.server");
        const result = await runDesignJob(supabaseAdmin, job.id);
        return json(result, { status: 200 });
      },

      GET: async ({ request }) => {
        if (!authOk(request)) return json({ error: { message: "Unauthorized" } }, { status: 401 });
        const url = new URL(request.url);
        const id = url.searchParams.get("id");
        const clientRef = url.searchParams.get("client_ref");
        const companyId = url.searchParams.get("company_id");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        if (id) {
          const { data: job } = await supabaseAdmin.from("design_jobs").select("*").eq("id", id).maybeSingle();
          if (!job) return json({ error: { message: "not_found" } }, { status: 404 });
          const { data: assets } = await supabaseAdmin
            .from("design_assets")
            .select("page, label, kind, url, mime, model, provider_slug")
            .eq("job_id", id)
            .order("page", { ascending: true });
          return json({
            job_id: job.id,
            status: job.status,
            kind: job.kind,
            client_ref: job.client_ref,
            company_id: job.company_id,
            conversation_id: job.conversation_id,
            art_direction: job.art_direction,
            references: job.refs,
            progress: job.progress,
            error: job.error,
            assets: assets ?? [],
          });
        }

        let q = supabaseAdmin
          .from("design_jobs")
          .select("id, status, kind, client_ref, company_id, created_at, finished_at")
          .order("created_at", { ascending: false })
          .limit(Math.min(100, Number(url.searchParams.get("limit") ?? 20)));
        if (clientRef) q = q.eq("client_ref", clientRef);
        if (companyId) q = q.eq("company_id", companyId);
        const { data } = await q;
        return json({ jobs: data ?? [] });
      },
    },
  },
});
