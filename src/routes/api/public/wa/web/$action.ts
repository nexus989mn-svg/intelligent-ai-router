// V46: conversa assinada (HMAC) com o servidor de WhatsApp Web (status/QR, sessão e mensagens).
import { createFileRoute } from "@tanstack/react-router";

const run = async ({ request, params }: { request: Request; params?: any }) => {
  const { waWebApi } = await import("@/lib/nexus/bots/public.server");
  return waWebApi(request, String(params?.action ?? ""));
};

export const Route = createFileRoute("/api/public/wa/web/$action")({
  server: { handlers: { POST: run } },
});
