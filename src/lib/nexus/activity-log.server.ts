// Registro unificado de atividade por fila (Gateway, Executor, Designer, Mídia)
// na aba Logs. Nunca interrompe o fluxo principal se o registro falhar.
export type ActivityQueue = "gateway" | "executor" | "designer" | "midia";

export async function logActivity(
  admin: any,
  entry: {
    queue: ActivityQueue;
    caller?: string | null;
    provider?: string | null;
    model?: string | null;
    success: boolean;
    latencyMs?: number;
    error?: string | null;
    status?: string;
  },
) {
  try {
    await admin.from("request_logs").insert({
      queue: entry.queue,
      caller: entry.caller ?? null,
      provider_slug: entry.provider ?? entry.queue,
      model: entry.model ?? null,
      success: entry.success,
      latency_ms: Math.max(0, Math.round(entry.latencyMs ?? 0)),
      status: entry.status ?? (entry.success ? "ok" : "error"),
      error: entry.error ? String(entry.error).slice(0, 500) : null,
    });
  } catch {
    /* log é auxiliar */
  }
}
