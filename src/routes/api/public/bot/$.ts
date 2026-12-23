// V46: balão, API e agenda do agente para qualquer site. Lógica em src/lib/nexus/bots/public.server.ts
import { createFileRoute } from "@tanstack/react-router";

const run = async ({ request, params }: { request: Request; params?: any }) => {
  const { botPublicApi } = await import("@/lib/nexus/bots/public.server");
  return botPublicApi(request, String(params?._splat ?? ""));
};

export const Route = createFileRoute("/api/public/bot/$")({
  server: { handlers: { GET: run, POST: run, OPTIONS: run } },
});
