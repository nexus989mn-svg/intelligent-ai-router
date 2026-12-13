import { createFileRoute } from "@tanstack/react-router";

function response(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function runnerAuthorized(request: Request) {
  const token = process.env["NEXUS_RUNNER_TOKEN"] ?? "";
  return Boolean(token) && request.headers.get("authorization") === `Bearer ${token}`;
}

export const Route = createFileRoute("/api/public/v1/design/research/$")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        {
          const { rateLimit } = await import("@/lib/nexus/security.server");
          const limited = rateLimit(request, "v1/design/research/$");
          if (limited) return limited;
        }
        if (!runnerAuthorized(request)) return response({ error: "unauthorized" }, 401);
        const operation = params._splat ?? "";
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        if (operation === "claim") {
          const { data: jobs } = await supabaseAdmin
            .from("design_jobs")
            .select("id, review_notes")
            .eq("status", "running")
            .eq("stage", "research_queued")
            .order("priority", { ascending: false })
            .order("created_at", { ascending: true })
            .limit(1);
          const job = jobs?.[0];
          if (!job) return response({ task: null });
          let requestData: Record<string, unknown> | undefined;
          try {
            const notes =
              typeof job.review_notes === "string"
                ? JSON.parse(job.review_notes)
                : job.review_notes;
            requestData = (notes as { research_request?: Record<string, unknown> } | null)
              ?.research_request;
          } catch {
            requestData = undefined;
          }
          if (!requestData) return response({ task: null });
          const { data: claimed } = await supabaseAdmin
            .from("design_jobs")
            .update({ stage: "research_running" })
            .eq("id", job.id)
            .eq("stage", "research_queued")
            .select("id")
            .maybeSingle();
          return response({ task: claimed ? { job_id: job.id, ...requestData } : null });
        }

        if (operation === "callback") {
          const jobId = String(body.job_id ?? "");
          if (!jobId) return response({ error: "job_id_required" }, 400);
          if (body.status === "failed") {
            await supabaseAdmin
              .from("design_jobs")
              .update({
                stage: "research_failed",
                error: String(body.error ?? "Pesquisa visual falhou").slice(0, 1000),
              })
              .eq("id", jobId);
            return response({ ok: true });
          }
          const incoming = Array.isArray(body.references) ? body.references.slice(0, 6) : [];
          const stored = [];
          for (let index = 0; index < incoming.length; index += 1) {
            const item = incoming[index] as Record<string, unknown>;
            const match = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(
              String(item.imageData ?? ""),
            );
            if (!match) continue;
            const bytes = Uint8Array.from(atob(match[2]), (char) => char.charCodeAt(0));
            if (bytes.byteLength < 12_000 || bytes.byteLength > 5_000_000) continue;
            const extension = match[1].includes("png")
              ? "png"
              : match[1].includes("webp")
                ? "webp"
                : "jpg";
            const path = `designer/references/${jobId}/${index + 1}.${extension}`;
            const { error } = await supabaseAdmin.storage.from("nexus-media").upload(path, bytes, {
              contentType: match[1],
              upsert: true,
            });
            if (error) continue;
            const { data: signed } = await supabaseAdmin.storage
              .from("nexus-media")
              .createSignedUrl(path, 60 * 60 * 24 * 365);
            if (!signed?.signedUrl) continue;
            stored.push({
              source: String(item.source ?? "reference"),
              pageUrl: String(item.pageUrl ?? ""),
              imageUrl: signed.signedUrl,
              mime: match[1],
              title: String(item.title ?? "Referência visual"),
              bytes: bytes.byteLength,
            });
          }
          if (stored.length < 3) {
            await supabaseAdmin
              .from("design_jobs")
              .update({
                stage: "research_failed",
                error: `Referências visuais insuficientes (${stored.length}/3)`,
              })
              .eq("id", jobId);
            return response({ error: "insufficient_references" }, 422);
          }
          await supabaseAdmin
            .from("design_jobs")
            .update({ stage: "references", refs: stored, error: null })
            .eq("id", jobId);
          return response({ ok: true, count: stored.length });
        }

        return response({ error: "not_found" }, 404);
      },
    },
  },
});
