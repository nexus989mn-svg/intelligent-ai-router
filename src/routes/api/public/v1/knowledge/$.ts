// API pública (V22). Lógica em src/lib/nexus/api/handlers.server.ts
import { createFileRoute } from "@tanstack/react-router";

const run = async ({ request, params }: { request: Request; params?: any }) => {
  const { knowledgeApi } = await import("@/lib/nexus/api/handlers.server");
  return knowledgeApi(request, params._splat ?? "");
};

export const Route = createFileRoute("/api/public/v1/knowledge/$")({
  server: { handlers: { GET: run, POST: run, OPTIONS: run } },
});
