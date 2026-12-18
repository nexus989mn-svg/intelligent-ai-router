// Especificação OpenAPI de todas as APIs da Nexus (pública: não tem segredo, só a descrição).
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/v1/openapi")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { openApiSpec } = await import("@/lib/nexus/api/catalog");
        return Response.json(openApiSpec(new URL(request.url).origin), { headers: { "Access-Control-Allow-Origin": "*" } });
      },
    },
  },
});
