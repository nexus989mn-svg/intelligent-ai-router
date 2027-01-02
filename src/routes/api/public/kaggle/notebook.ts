// Carregador de 1 linha: serve o notebook "tudo-em-um" com o SLUG já trocado.
// Numa célula de qualquer plataforma (Colab/Lightning/Saturn/Paperspace), basta:
//   import urllib.request as u;exec(u.urlopen("https://intelligent-ai-router.lovable.app/api/public/kaggle/notebook?slug=colab").read().decode())
// Assim não precisa colar 280 linhas — uma linha baixa e roda tudo.
import { createFileRoute } from "@tanstack/react-router";
import { KAGGLE_SOURCE_B64 } from "@/lib/nexus/media/kaggle-sources";
import { GPU_PROVIDERS } from "@/lib/nexus/media/catalog";

function b64ToUtf8(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder("utf-8").decode(bytes);
}

export const Route = createFileRoute("/api/public/kaggle/notebook")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const u = new URL(request.url);
        // Protegido: só entrega o notebook com o token certo (evita expor o conteúdo publicamente).
        const tok = process.env.KAGGLE_URL_TOKEN || "nxkg_k29fJ4aQ7pR1vX8s";
        if (u.searchParams.get("token") !== tok)
          return new Response("# unauthorized\n", {
            status: 401,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        const slug = u.searchParams.get("slug") || "kaggle";
        if (!GPU_PROVIDERS.has(slug))
          return new Response(`# slug inválido: ${slug}\n`, {
            status: 400,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        // Base é o notebook tudo-em-um (guardado em base64 na entrada "kaggle").
        let src = b64ToUtf8(KAGGLE_SOURCE_B64["kaggle"] ?? "");
        // Troca só a linha do SLUG pelo pedido (?slug=colab, lightning, ...).
        src = src.replace(/^SLUG = "[^"]*".*$/m, `SLUG = "${slug}"   # carregado pela Nexus`);
        return new Response(src, {
          status: 200,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store",
          },
        });
      },
    },
  },
});
