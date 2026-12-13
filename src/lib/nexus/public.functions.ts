// Public stats for the home screen — no auth required, no secrets exposed.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const publicGetStatus = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: providers } = await supabaseAdmin
    .from("providers")
    .select("name, slug, status, enabled, queue_position, last_used_at")
    .order("queue_position", { ascending: true });

  const active = (providers ?? []).filter((p) => p.enabled && p.status === "active");
  const { count: totalRequests } = await supabaseAdmin
    .from("request_logs")
    .select("*", { count: "exact", head: true });
  const { data: lastOk } = await supabaseAdmin
    .from("request_logs")
    .select("ts, provider_slug")
    .eq("success", true)
    .order("ts", { ascending: false })
    .limit(1)
    .maybeSingle();

  return {
    online: active.length > 0,
    activeCount: active.length,
    totalProviders: providers?.length ?? 0,
    currentProvider: active[0]?.name ?? null,
    totalRequests: totalRequests ?? 0,
    lastActivity: lastOk?.ts ?? null,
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
