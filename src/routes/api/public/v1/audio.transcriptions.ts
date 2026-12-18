// API pública (V22). Lógica em src/lib/nexus/api/handlers.server.ts
import { createFileRoute } from "@tanstack/react-router";

const run = async ({ request }: { request: Request; params?: any }) => {
  const { transcriptionsApi } = await import("@/lib/nexus/api/handlers.server");
  return transcriptionsApi(request);
};

export const Route = createFileRoute("/api/public/v1/audio/transcriptions")({
  server: { handlers: { GET: run, POST: run, OPTIONS: run } },
});
