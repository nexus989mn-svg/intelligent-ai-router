// Memória do OmniRoute: o servidor dele (Render grátis) perde o disco quando dorme.
// Ao acordar ele baixa daqui o backup da pasta de dados; enquanto roda, manda de volta.
//   GET /api/public/omniroute/backup  → último backup (application/octet-stream) ou 404
//   PUT /api/public/omniroute/backup  → guarda o backup (o anterior vira data.prev.bin)
// Autenticação: Authorization: Bearer <OMNIROUTE_BACKUP_TOKEN>
// Fica num bucket PRIVADO do Storage; só o service role do servidor lê e escreve.
import { createFileRoute } from "@tanstack/react-router";

const BUCKET = "omniroute-backup";
const CURRENT = "data.bin";
const PREVIOUS = "data.prev.bin";
const MAX_BYTES = 45 * 1024 * 1024;

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function backupAuthorized(header: string | null, token: string | undefined) {
  if (!token || token.length < 16) return false;
  return safeEqual(header ?? "", `Bearer ${token}`);
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

async function ensureBucket(db: any) {
  const { error } = await db.storage.createBucket(BUCKET, { public: false });
  if (error && !/exist/i.test(error.message ?? "")) throw new Error(error.message);
}

export const Route = createFileRoute("/api/public/omniroute/backup")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (
          !backupAuthorized(
            request.headers.get("authorization"),
            process.env.OMNIROUTE_BACKUP_TOKEN,
          )
        )
          return json({ error: "unauthorized" }, 401);
        const db = await admin();
        const { data, error } = await db.storage.from(BUCKET).download(CURRENT);
        if (error || !data) {
          // Só responde "sem backup" (404) quando a listagem CONFIRMA que o arquivo não existe.
          // Qualquer dúvida vira 500, e o OmniRoute não sobrescreve o backup bom com um vazio.
          const list = await db.storage.from(BUCKET).list("", { search: CURRENT });
          const bucketMissing = /not.?found|does not exist/i.test(
            String(list.error?.message ?? ""),
          );
          const absent = !list.error && !(list.data ?? []).some((f: any) => f.name === CURRENT);
          if (bucketMissing || absent) return json({ error: "sem backup" }, 404);
          return json({ error: String(error?.message ?? "falha ao baixar") }, 500);
        }
        return new Response(await data.arrayBuffer(), {
          headers: { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" },
        });
      },
      PUT: async ({ request }) => {
        if (
          !backupAuthorized(
            request.headers.get("authorization"),
            process.env.OMNIROUTE_BACKUP_TOKEN,
          )
        )
          return json({ error: "unauthorized" }, 401);
        const bytes = new Uint8Array(await request.arrayBuffer());
        if (bytes.length < 20) return json({ error: "backup vazio" }, 400);
        if (bytes.length > MAX_BYTES) return json({ error: "backup grande demais" }, 413);
        const db = await admin();
        await ensureBucket(db);
        // Guarda o anterior antes de sobrescrever (se der ruim, dá pra voltar um passo).
        try {
          await db.storage.from(BUCKET).remove([PREVIOUS]);
          await db.storage.from(BUCKET).copy(CURRENT, PREVIOUS);
        } catch {
          /* primeira vez: ainda não existe backup anterior */
        }
        const { error } = await db.storage
          .from(BUCKET)
          .upload(CURRENT, bytes, { contentType: "application/octet-stream", upsert: true });
        if (error) return json({ error: error.message }, 500);
        return json({ ok: true, bytes: bytes.length });
      },
    },
  },
});
