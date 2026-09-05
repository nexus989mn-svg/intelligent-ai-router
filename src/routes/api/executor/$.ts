// Nexus Executor — rota canônica (espelho de /api/public/executor/*).
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/executor/$")({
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
        const { handleExecutorRequest } = await import("@/lib/executor/http.server");
        return handleExecutorRequest(request, params._splat ?? "");
      },
    },
  },
});
