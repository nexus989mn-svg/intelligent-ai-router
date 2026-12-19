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
        // O Storage devolve Blob/File com metadados próprios. Materializar os bytes
        // e definir o MIME explicitamente evita que o runtime preserve um tipo
        // genérico/textual do objeto e faça o navegador mostrar o HTML como código.
        const body = await dl.data.arrayBuffer();
        const contentType = mimeOf(servedFile);
        return new Response(body, {
          status: 200,
          headers: {
            ...PREVIEW_HEADERS,
            "Content-Type": contentType,
            "Content-Length": String(body.byteLength),
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});
