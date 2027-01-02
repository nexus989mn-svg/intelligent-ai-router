// Auto-URL do Kaggle: o notebook avisa a URL do túnel sozinho ao ligar, e a Nexus
// atualiza o base_url do provedor. Assim o usuário nunca mais digita URL.
//   POST /api/public/kaggle/url  { slug, url, token }
//     slug  = "kaggle" (notebook 1) ou "kaggle-hd" (notebook 2)
//     url   = a URL atual do túnel (trycloudflare / ngrok)
//     token = o segredo compartilhado (KAGGLE_URL_TOKEN ou o padrão embutido)
import { createFileRoute } from "@tanstack/react-router";
import { GPU_PROVIDERS } from "@/lib/nexus/media/catalog";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Segredo compartilhado com os notebooks. Pode ser trocado por env na Nexus.
const TOKEN = process.env.KAGGLE_URL_TOKEN || "nxkg_k29fJ4aQ7pR1vX8s";
// Família de GPU grátis: kaggle, kaggle-hd, colab, lightning, saturn, paperspace.
const ALLOWED = GPU_PROVIDERS;
const URL_OK =
  /^https:\/\/[-\w.]+\.(trycloudflare\.com|ngrok-free\.app|ngrok\.app|ngrok\.io|ngrok\.dev)(\/.*)?$/i;

export const Route = createFileRoute("/api/public/kaggle/url")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: any = {};
        try {
          body = await request.json();
        } catch {
          return json({ error: "json inválido" }, 400);
        }
        if (String(body.token ?? "") !== TOKEN) return json({ error: "unauthorized" }, 401);
        const slug = String(body.slug ?? "");
        const url = String(body.url ?? "").trim();
        if (!ALLOWED.has(slug)) return json({ error: "slug inválido" }, 400);
        if (!URL_OK.test(url)) return json({ error: "url inválida" }, 400);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = await (supabaseAdmin as any)
          .from("providers")
          .update({
            base_url: url.replace(/\/+$/, ""),
            enabled: true,
            status: "active",
            updated_at: new Date().toISOString(),
          })
          .eq("slug", slug);
        if (error) return json({ error: error.message }, 500);
        return json({ ok: true, slug, url: url.replace(/\/+$/, "") });
      },
    },
  },
});
