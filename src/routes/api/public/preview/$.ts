// Prévia dos projetos do "Criar projeto": /api/public/preview/<id>/<chave>/<arquivo>
// Isolada com CSP sandbox: o site gerado não acessa nada da Nexus.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/preview/$")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const [id, key, ...rest] = String(params._splat ?? "").split("/");
        if (!/^[0-9a-f-]{36}$/i.test(id ?? "") || !/^[0-9a-f]{24}$/.test(key ?? "")) return new Response("Não encontrado", { status: 404 });
        const { mimeOf, previewFile, shouldFallbackToIndex, PREVIEW_HEADERS } = await import("@/lib/nexus/preview");
        const file = previewFile(rest.join("/"));
        if (!file) return new Response("Não encontrado", { status: 404 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = supabaseAdmin as any;
        const { data: job } = await db.from("mq_jobs").select("kind, meta").eq("id", id).maybeSingle();
        if (job?.kind !== "build" || job.meta?.preview_key !== key || !job.meta?.preview_ok) return new Response("Prévia não encontrada", { status: 404 });
        let servedFile = file;
        const bucket = db.storage.from("nexus-media");
        const objectPath = () => `builds/${id}/site/${servedFile}`;
        // Confirma que o arquivo existe antes de assinar; rotas SPA usam index.html.
        let exists = await bucket.list(`builds/${id}/site/${servedFile.includes("/") ? servedFile.slice(0, servedFile.lastIndexOf("/")) : ""}`, {
          search: servedFile.split("/").pop(),
          limit: 10,
        });
        const found = (exists.data ?? []).some((item: any) => item.name === servedFile.split("/").pop());
        if (!found && shouldFallbackToIndex(servedFile)) {
          servedFile = "index.html";
          exists = await bucket.list(`builds/${id}/site`, { search: "index.html", limit: 10 });
        }
        const indexFound = servedFile === "index.html" && (exists.data ?? []).some((item: any) => item.name === "index.html");
        if (!found && !indexFound) return new Response("Não encontrado", { status: 404, headers: PREVIEW_HEADERS });
        // Entrega os bytes direto pelo Storage assinado, evitando que o proxy da prévia
        // transfira cada bundle/imagem pelo runtime da aplicação/Cloudflare.
        const signed = await bucket.createSignedUrl(objectPath(), 60 * 60);
        if (signed.error || !signed.data?.signedUrl) {
          return new Response("Falha ao abrir arquivo da prévia", { status: 502, headers: PREVIEW_HEADERS });
        }
        return Response.redirect(signed.data.signedUrl, 302);
      },
    },
  },
});
