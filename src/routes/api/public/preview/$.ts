// Prévia dos projetos do "Criar projeto": /api/public/preview/<id>/<chave>/<arquivo>
// Isolada com CSP sandbox: o site gerado não acessa nada da Nexus.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/preview/$")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const [id, key, ...rest] = String(params._splat ?? "").split("/");
        if (!/^[0-9a-f-]{36}$/i.test(id ?? "") || !/^[0-9a-f]{24}$/.test(key ?? "")) return new Response("Não encontrado", { status: 404 });
        const { mimeOf, previewFile, PREVIEW_HEADERS } = await import("@/lib/nexus/preview");
        const file = previewFile(rest.join("/"));
        if (!file) return new Response("Não encontrado", { status: 404 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = supabaseAdmin as any;
        const { data: job } = await db.from("mq_jobs").select("kind, meta").eq("id", id).maybeSingle();
        if (job?.kind !== "build" || job.meta?.preview_key !== key || !job.meta?.preview_ok) return new Response("Prévia não encontrada", { status: 404 });
        // V49: endereço fixo do projeto mostra o último ajuste pronto
        let from = id!;
        if (job.meta?.current_id && /^[0-9a-f-]{36}$/i.test(job.meta.current_id)) {
          const { data: cur } = await db.from("mq_jobs").select("meta").eq("id", job.meta.current_id).maybeSingle();
          if (cur?.meta?.preview_ok && cur.meta?.root_id === id) from = job.meta.current_id;
        }
        let dl = await db.storage.from("nexus-media").download(`builds/${from}/site/${file}`);
        if ((dl.error || !dl.data) && file !== "index.html" && !/\.[a-z0-9]{1,6}$/i.test(file)) dl = await db.storage.from("nexus-media").download(`builds/${from}/site/index.html`);
        if (dl.error || !dl.data) return new Response("Não encontrado", { status: 404, headers: PREVIEW_HEADERS });
        // a página muda a cada ajuste no mesmo endereço: o HTML não fica guardado no navegador
        const html = file === "index.html" || !/\.[a-z0-9]{1,6}$/i.test(file);
        return new Response(dl.data, { headers: { "Content-Type": html ? "text/html; charset=utf-8" : mimeOf(file), ...PREVIEW_HEADERS, ...(html ? { "Cache-Control": "no-cache" } : {}) } });
      },
    },
  },
});
