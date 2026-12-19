// Nexus Design — API pública para o n8n.
// POST /api/public/v1/design/jobs   → cria pedido e devolve o resultado final na resposta (async=true só enfileira)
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
  if (!token) return false;
  const header = req.headers.get("authorization") || "";
  return header === `Bearer ${token}` || req.headers.get("x-api-key") === token;
}

function companyInput(body: any) {
  return (
    body.company_id ??
    body.companyId ??
    body.company_slug ??
    body.companySlug ??
    body.tenant_id ??
    body.tenantId
  );
}

const KINDS = ["catalog", "menu", "logo", "brand_identity", "social_post", "flyer", "video"];

export const Route = createFileRoute("/api/public/v1/design/jobs")({
  server: {
    handlers: {
      OPTIONS: () => new Response(null, { status: 204, headers: CORS }),

      POST: async ({ request }) => {
        {
          const { rateLimit } = await import("@/lib/nexus/security.server");
          const limited = rateLimit(request, "v1/design/jobs");
          if (limited) return limited;
        }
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
            return json(
              { error: { message: "callback_url deve ser uma URL HTTPS válida" } },
              { status: 400 },
            );
          }
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { parseBrief, validateDesignContent } = await import("@/lib/nexus/design/brief");
        const spec = parseBrief(brief, body);
        if (body.kind && !KINDS.includes(String(body.kind)))
          return json(
            { error: { message: `kind inválido (use ${KINDS.join(", ")})` } },
            { status: 400 },
          );
        const invalid = validateDesignContent(spec);
        if (invalid)
          return json(
            {
              status: "failed",
              language: spec.language,
              error: invalid,
              image_url: null,
              assets: [],
            },
            { status: 422 },
          );

        let companyId: string | null = null;
        const company = companyInput(body);
        if (company) {
          const value = String(company).trim();
          const isUuid =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
              value,
            );
          let matches: any[] | null = null;
          if (isUuid) {
            const result = await supabaseAdmin.from("executor_companies").select("id, enabled, name, slug").eq("id", value).limit(2);
            matches = result.data;
          } else {
            // Valores ficam em filtros separados: texto da empresa nunca vira sintaxe PostgREST.
            const [bySlug, byName] = await Promise.all([
              supabaseAdmin.from("executor_companies").select("id, enabled, name, slug").eq("slug", value).limit(2),
              supabaseAdmin.from("executor_companies").select("id, enabled, name, slug").eq("name", value).limit(2),
            ]);
            matches = [...(bySlug.data ?? []), ...(byName.data ?? [])].filter(
              (row, index, rows) => rows.findIndex((candidate) => candidate.id === row.id) === index,
            );
          }
          let found = matches ?? [];
          if (!found.length) {
            // Igual ao Executor: a primeira chamada de uma empresa nova a registra,
            // para várias empresas usarem o Designer sem cadastro prévio.
            const id = isUuid ? value : crypto.randomUUID();
            const slug = isUuid
              ? `company-${value.slice(0, 8)}`
              : value
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, "-")
                  .replace(/^-+|-+$/g, "") || `company-${id.slice(0, 8)}`;
            const created = await supabaseAdmin
              .from("executor_companies")
              .insert({ id, name: value, slug, enabled: true, max_concurrent_browsers: 3 })
              .select("id, enabled, name, slug")
              .single();
            if (created.data) found = [created.data];
            else {
              const again = await supabaseAdmin
                .from("executor_companies")
                .select("id, enabled, name, slug")
                .eq(isUuid ? "id" : "slug", isUuid ? id : slug)
                .limit(1);
              if (!again.data?.length)
                return json(
                  {
                    error: { message: `company_register_failed: ${created.error?.message ?? ""}` },
                  },
                  { status: 500 },
                );
              found = again.data;
            }
          }
          matches = found;
          if (matches.length > 1)
            return json({ error: { message: "company_ambiguous" } }, { status: 409 });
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
            spec: spec as any,
            priority: Math.min(9, Math.max(1, Number(body.priority ?? 5))),
            callback_url: body.callback_url ?? null,
            intercept: body.intercept === true,
            source: "n8n",
          })
          .select("id, status, kind, client_ref, company_id, created_at")
          .single();
        if (error) return json({ error: { message: error.message } }, { status: 500 });

        // Padrão: o n8n espera e recebe o resultado final na própria resposta.
        // async=true (ou wait=false) devolve só o id para consulta posterior.
        const asyncMode = body.async === true || body.wait === false || body.sync === false;
        const { processDesignQueue } = await import("@/lib/nexus/design/runner.server");
        if (asyncMode) {
          void processDesignQueue(supabaseAdmin).catch(async (queueError) => {
            const message = queueError instanceof Error ? queueError.message : String(queueError);
            await supabaseAdmin
              .from("design_jobs")
              .update({ error: `Falha ao iniciar a fila: ${message}`.slice(0, 1000) })
              .eq("id", job.id)
              .eq("status", "queued");
          });
          return json(
            {
              job_id: job.id,
              status: "queued",
              language: spec.language,
              kind: job.kind,
              client_ref: job.client_ref,
              company_id: job.company_id,
              received: spec,
              result_url: `${new URL(request.url).origin}/api/public/v1/design/jobs?id=${job.id}`,
            },
            { status: 201 },
          );
        }

        const deadline =
          Date.now() + Math.min(600, Math.max(30, Number(body.timeout_seconds ?? 540))) * 1000;
        const TERMINAL = ["completed", "partial", "failed", "review", "cancelled"];
        let current: any = null;
        while (Date.now() < deadline) {
          const { data } = await supabaseAdmin
            .from("design_jobs")
            .select("*")
            .eq("id", job.id)
            .maybeSingle();
          current = data;
          if (!current || TERMINAL.includes(current.status)) break;
          // Respeita a fila: processa por prioridade; se ainda não for a vez, aguarda.
          if (current.status === "queued") await processDesignQueue(supabaseAdmin);
          else await new Promise((resolve) => setTimeout(resolve, 3_000));
        }
        const { data: assets } = await supabaseAdmin
          .from("design_assets")
          .select("page, label, kind, url, mime, model, provider_slug")
          .eq("job_id", job.id)
          .order("page", { ascending: true });
        const done = current && TERMINAL.includes(current.status);
        const { publicDesignStatus } = await import("@/lib/nexus/design/delivery");
        const deliveryStatus = publicDesignStatus(current ?? {}, assets ?? []);
        const { statusMessage, normalizeLanguage } = await import("@/lib/nexus/language");
        const lang = normalizeLanguage(spec.language) ?? "pt-BR";
        return json(
          {
            job_id: job.id,
            language: lang,
            message: statusMessage(deliveryStatus === "completed" ? "done" : deliveryStatus, lang),
            status: deliveryStatus,
            finished: Boolean(done),
            kind: job.kind,
            client_ref: job.client_ref,
            company_id: job.company_id,
            conversation_id: current?.conversation_id ?? null,
            image_url: assets?.find((asset) => asset.url)?.url ?? null,
            assets: assets ?? [],
            art_direction: current?.art_direction ?? null,
            references: current?.refs ?? [],
            progress: current?.progress ?? [],
            quality_warnings: (current?.progress ?? [])
              .filter((entry: any) => entry.stage === "quality_note")
              .map((entry: any) => entry.message),
            error: current?.error ?? null,
            result_url: `${new URL(request.url).origin}/api/public/v1/design/jobs?id=${job.id}`,
          },
          { status: done ? 200 : 202 },
        );
      },

      GET: async ({ request }) => {
        if (!authOk(request)) return json({ error: { message: "Unauthorized" } }, { status: 401 });
        const url = new URL(request.url);
        const id = url.searchParams.get("id");
        const clientRef = url.searchParams.get("client_ref");
        const companyId = url.searchParams.get("company_id");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        if (id) {
          const { data: job } = await supabaseAdmin
            .from("design_jobs")
            .select("*")
            .eq("id", id)
            .maybeSingle();
          if (!job) return json({ error: { message: "not_found" } }, { status: 404 });
          const { data: assets } = await supabaseAdmin
            .from("design_assets")
            .select("page, label, kind, url, mime, model, provider_slug")
            .eq("job_id", id)
            .order("page", { ascending: true });
          const { publicDesignStatus } = await import("@/lib/nexus/design/delivery");
          return json({
            job_id: job.id,
            status: publicDesignStatus(job as any, assets ?? []),
            kind: job.kind,
            client_ref: job.client_ref,
            company_id: job.company_id,
            conversation_id: job.conversation_id,
            art_direction: job.art_direction,
            references: job.refs,
            progress: job.progress,
            error: job.error,
            image_url: assets?.find((asset) => asset.url)?.url ?? null,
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
