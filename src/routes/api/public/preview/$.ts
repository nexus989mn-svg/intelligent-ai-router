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
        let dl = await db.storage.from("nexus-media").download(`builds/${id}/site/${servedFile}`);
        // Rotas SPA (ex.: /dashboard) são servidas pelo index.html.
        // O MIME precisa refletir o arquivo realmente entregue, não a URL pedida.
        if ((dl.error || !dl.data) && shouldFallbackToIndex(servedFile)) {
          servedFile = "index.html";
          dl = await db.storage.from("nexus-media").download(`builds/${id}/site/${servedFile}`);
        }
        if (dl.error || !dl.data) return new Response("Não encontrado", { status: 404, headers: PREVIEW_HEADERS });
        // Arquivos estáticos (JS/CSS/imagens/fontes) são servidos pelo próprio
        // Storage via URL assinada. Isso evita que o proxy da aplicação/Cloudflare
        // interrompa ou transforme bundles durante a transferência para o iframe.
        // O HTML continua passando pela rota para manter o controle de MIME e CSP.
        if (servedFile !== "index.html" && !shouldFallbackToIndex(servedFile)) {
          const signed = await db.storage
            .from("nexus-media")
            .createSignedUrl(`builds/${id}/site/${servedFile}`, 60 * 30);
          if (signed.error || !signed.data?.signedUrl) {
            return new Response("Falha ao abrir recurso da prévia", {
              status: 502,
              headers: { ...PREVIEW_HEADERS, "Content-Type": "text/plain; charset=utf-8" },
            });
          }
          return Response.redirect(signed.data.signedUrl, 302);
        }
        const body = await dl.data.arrayBuffer();
        return new Response(body, {
          status: 200,
          headers: {
            ...PREVIEW_HEADERS,
            "Content-Type": mimeOf(servedFile),
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});
