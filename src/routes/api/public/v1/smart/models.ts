// Smart Routing — listagem de modelos ISOLADA para o Bolt DLY.
// GET /api/public/v1/smart/models  → expõe o modelo virtual "nexus-code" (Project Queue).
import { createFileRoute } from "@tanstack/react-router";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, Accept, Origin",
  "Access-Control-Max-Age": "86400",
};

function authOk(req: Request) {
  const token = process.env.NEXUS_GATEWAY_TOKEN;
  // V42: fechado quando a chave de proteção não está configurada (antes liberava tudo)
  if (!token || token.length < 16) return false;
  return (req.headers.get("authorization") || "") === `Bearer ${token}`;
}

export const Route = createFileRoute("/api/public/v1/smart/models")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      GET: async ({ request }) => {
        if (!authOk(request)) {
          return new Response(JSON.stringify({ error: { message: "Unauthorized" } }), {
            status: 401, headers: { "Content-Type": "application/json", ...CORS },
          });
        }
        const now = Math.floor(Date.now() / 1000);
        return new Response(JSON.stringify({
          object: "list",
          data: [
            { id: "nexus-code", object: "model", created: now, owned_by: "nexus-smart-routing" },
          ],
        }), { headers: { "Content-Type": "application/json", ...CORS } });
      },
    },
  },
});
