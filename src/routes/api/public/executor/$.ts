// Nexus Executor — API pública (n8n, runner, integrações externas).
// Autenticação: Bearer EXECUTOR_API_KEY (clientes) ou Bearer NEXUS_RUNNER_TOKEN (runner).
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/executor/$")({
  server: {
    handlers: {
      OPTIONS: async ({ request }) => {
        const { handleExecutorRequest } = await import("@/lib/executor/http.server");
        return handleExecutorRequest(request, "");
      },
      GET: async ({ request, params }) => {
        const { handleExecutorRequest } = await import("@/lib/executor/http.server");
        return handleExecutorRequest(request, params._splat ?? "");
      },
      POST: async ({ request, params }) => {
        {
          const { rateLimit } = await import("@/lib/nexus/security.server");
          const limited = rateLimit(request, "executor/$");
          if (limited) return limited;
        }
        const { handleExecutorRequest } = await import("@/lib/executor/http.server");
        return handleExecutorRequest(request, params._splat ?? "");
      },
    },
  },
});
