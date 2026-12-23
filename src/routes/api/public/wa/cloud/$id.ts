// V46: webhook da API oficial do WhatsApp (Meta) para um número de um agente.
import { createFileRoute } from "@tanstack/react-router";

const run = async ({ request, params }: { request: Request; params?: any }) => {
  const { waCloudWebhook } = await import("@/lib/nexus/bots/public.server");
  return waCloudWebhook(request, String(params?.id ?? ""));
};

export const Route = createFileRoute("/api/public/wa/cloud/$id")({
  server: { handlers: { GET: run, POST: run } },
});
