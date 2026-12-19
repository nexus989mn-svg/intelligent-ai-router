// Public stats for the home screen — no auth required, no secrets exposed.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const publicGetStatus = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: providers } = await supabaseAdmin
    .from("providers")
    .select("name, slug, status, enabled, queue_position, last_used_at, request_count")
    .order("queue_position", { ascending: true });

  const active = (providers ?? []).filter((p) => p.enabled && p.status === "active");
  // Agregados públicos vêm do contador dos provedores, sem ler o histórico privado de chamadas.
  const totalRequests = (providers ?? []).reduce((sum, p) => sum + Number(p.request_count ?? 0), 0);
  const lastActivity = (providers ?? []).reduce<string | null>((latest, p) => {
    if (!p.last_used_at) return latest;
    return !latest || p.last_used_at > latest ? p.last_used_at : latest;
  }, null);

  return {
    online: active.length > 0,
    activeCount: active.length,
    totalProviders: providers?.length ?? 0,
    currentProvider: active[0]?.name ?? null,
    totalRequests,
    lastActivity,
  };
});

// Teste rápido: somente o admin logado (antes era aberto e consumia a cota dos provedores).
export const publicRunTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { prompt: string }) => {
    const p = (d?.prompt ?? "").toString().trim();
    if (!p) throw new Error("Prompt vazio");
    if (p.length > 1000) throw new Error("Prompt muito longo");
    return { prompt: p };
  })
  .handler(async ({ data, context }) => {
    const { requireAdmin } = await import("./security.server");
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { runGateway } = await import("./gateway");
    const res = await runGateway(supabaseAdmin, {
      messages: [{ role: "user", content: data.prompt }],
      max_tokens: 256,
    });
    return res;
  });
