// V42: entrega o motor de construção para a máquina do GitHub de um membro.
// Só com o token de um projeto em andamento (o mesmo que a máquina recebe no disparo).
import { createFileRoute } from "@tanstack/react-router";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export const Route = createFileRoute("/api/public/film/motor")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const id = new URL(request.url).searchParams.get("id") ?? "";
        if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "id inválido" }, 400);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: job } = await (supabaseAdmin as any).from("mq_jobs").select("id, kind, status, meta").eq("id", id).eq("kind", "build").maybeSingle();
        const { jobTokenOk } = await import("./job");
        if (!job || !(await jobTokenOk(request.headers.get("authorization"), job))) return json({ error: "unauthorized" }, 401);
        const { motorFiles } = await import("@/lib/nexus/member-github.server");
        return json({ files: await motorFiles() });
      },
    },
  },
});
