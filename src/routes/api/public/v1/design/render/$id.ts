// Página HTML da peça criada pela IA Nexus, aberta pelo Executor para captura.
// O id é um UUID aleatório (não adivinhável) e a página contém apenas a arte.
import { createFileRoute } from "@tanstack/react-router";
import { bearerCredentialOk } from "@/lib/nexus/http-auth";

export const Route = createFileRoute("/api/public/v1/design/render/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        if (!bearerCredentialOk(request.headers, process.env["NEXUS_GATEWAY_TOKEN"], true))
          return new Response("unauthorized", { status: 401 });
        if (!/^[0-9a-f-]{36}$/i.test(params.id)) return new Response("not found", { status: 404 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data, error } = await supabaseAdmin.storage.from("nexus-media").download(`design/html/${params.id}.html`);
        if (error || !data) return new Response("not found", { status: 404 });
        return new Response(await data.text(), {
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
        });
      },
    },
  },
});
