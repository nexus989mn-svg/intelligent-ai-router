// Nexus IA — server fn de chat (usuário autenticado) reutilizando o gateway.
// Aditivo: não altera gateway, providers, logs ou rotas existentes.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { runGateway } from "./gateway";
import type { ChatMessage } from "./adapters";

export const nexusChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { messages: ChatMessage[]; temperature?: number }) => {
    if (!d || !Array.isArray(d.messages) || d.messages.length === 0) {
      throw new Error("messages required");
    }
    return d;
  })
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await runGateway(supabaseAdmin, {
      messages: data.messages,
      temperature: data.temperature,
    });
    if (!result.ok) {
      return {
        ok: false as const,
        error: result.error,
        attempts: result.attempts,
        tried: result.tried,
      };
    }
    return {
      ok: true as const,
      text: result.text,
      provider: result.provider_slug,
      providerName: result.provider_name,
      model: result.model,
      latencyMs: result.latency_ms,
      attempts: result.attempts,
    };
  });
