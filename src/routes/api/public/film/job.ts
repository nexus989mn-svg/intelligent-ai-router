// Ponte com o GitHub Actions que faz os filmes em código (tools/nexus-film/agent.mjs).
//   GET  /api/public/film/job?id=  → o pedido (estilo, tema, duração)
//   POST /api/public/film/job?id=  → etapa ({ stage, attempt?, error? })
//   POST /api/public/film/job?id=  com { op: "ai", messages } → resposta da IA da Nexus
//   PUT  /api/public/film/job?id=  → o MP4 pronto
// Autenticação: Authorization: Bearer <token do pedido> (criado pela Nexus, só vale para aquele filme)
// ou o NEXUS_GATEWAY_TOKEN. Assim o GitHub não precisa de segredo nenhum.
import { createFileRoute } from "@tanstack/react-router";

const BUCKET = "nexus-media";
const MAX_BYTES = 90 * 1024 * 1024;
const SIGNED_TTL = 60 * 60 * 24 * 365;

export function filmAuthorized(header: string | null, token: string | undefined) {
  if (!token || token.length < 16) return false;
  const want = `Bearer ${token}`;
  const got = header ?? "";
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export async function sha256Hex(text: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** Token do pedido: só vale para esse filme e enquanto ele não terminou. */
export async function jobTokenOk(header: string | null, job: any) {
  const m = /^Bearer (\S{32,})$/.exec(header ?? "");
  if (!m || !job?.meta?.token_hash || ["succeeded", "failed"].includes(job.status)) return false;
  return filmAuthorized(`Bearer ${await sha256Hex(m[1]!)}`, job.meta.token_hash);
}

async function load(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: json({ error: "id inválido" }, 400) };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const { data: job } = await db.from("mq_jobs").select("*").eq("id", id).in("kind", ["film", "voice_gh"]).maybeSingle();
  const header = request.headers.get("authorization");
  const ok = filmAuthorized(header, process.env.NEXUS_GATEWAY_TOKEN) || (job && (await jobTokenOk(header, job)));
  if (!ok) return { error: json({ error: "unauthorized" }, 401) };
  if (!job) return { error: json({ error: "pedido não encontrado" }, 404) };
  return { db, job };
}

export const Route = createFileRoute("/api/public/film/job")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const r = await load(request);
        if (r.error) return r.error;
        // amostra de voz passa pela Nexus: o armazenamento recusa downloads diretos da máquina do GitHub (403)
        if (new URL(request.url).searchParams.get("asset") === "ref") {
          const url = r.job.meta?.ref_url;
          if (r.job.kind !== "voice_gh" || !url) return json({ error: "sem amostra" }, 404);
          const a = await fetch(url);
          if (!a.ok) return json({ error: `amostra indisponível (${a.status})` }, 502);
          return new Response(a.body, { headers: { "Content-Type": a.headers.get("content-type") ?? "application/octet-stream" } });
        }
        await r.db
          .from("mq_jobs")
          .update({ status: "running", started_at: new Date().toISOString(), meta: { ...r.job.meta, stage: "começando" } })
          .eq("id", r.job.id);
        if (r.job.kind === "voice_gh")
          return json({ id: r.job.id, text: r.job.prompt, ref_url: r.job.meta?.ref_url, language: r.job.meta?.language ?? "pt" });
        return json({ id: r.job.id, topic: r.job.prompt, style: r.job.meta?.style, seconds: r.job.meta?.seconds });
      },
      POST: async ({ request }) => {
        const r = await load(request);
        if (r.error) return r.error;
        const b = (await request.json().catch(() => ({}))) as {
          stage?: string;
          attempt?: number;
          error?: string;
          op?: string;
          messages?: any[];
        };
        if (b.op === "ai") {
          // a IA da Nexus escreve o filme (fila normal, especialidade código)
          if (!Array.isArray(b.messages) || !b.messages.length || b.messages.length > 20)
            return json({ error: "mensagens inválidas" }, 400);
          const { runGateway } = await import("@/lib/nexus/gateway");
          const res = await runGateway(
            r.db,
            { messages: b.messages, max_tokens: 12000, temperature: 0.4 },
            { specialty: "code" as any },
          );
          return res.ok ? json({ content: res.text }) : json({ error: res.error ?? "IA indisponível" }, 502);
        }
        const stage = String(b.stage ?? "").slice(0, 40);
        const failed = stage === "falhou";
        await r.db
          .from("mq_jobs")
          .update({
            ...(failed
              ? { status: "failed", error: String(b.error ?? "falhou").slice(0, 500), finished_at: new Date().toISOString() }
              : {}),
            meta: {
              ...r.job.meta,
              stage,
              attempt: Number(b.attempt) || r.job.meta?.attempt || null,
              ...((b as any).seconds ? { seconds: Number((b as any).seconds) || null } : {}),
            },
          })
          .eq("id", r.job.id);
        return json({ ok: true });
      },
      PUT: async ({ request }) => {
        const r = await load(request);
        if (r.error) return r.error;
        const bytes = new Uint8Array(await request.arrayBuffer());
        if (bytes.length < 1000) return json({ error: "arquivo vazio" }, 400);
        if (bytes.length > MAX_BYTES) return json({ error: "arquivo grande demais" }, 413);
        const voice = r.job.kind === "voice_gh";
        const mime = voice ? "audio/mpeg" : "video/mp4";
        const path = `${voice ? "voice" : "film"}/${new Date().toISOString().slice(0, 10)}/${r.job.id}.${voice ? "mp3" : "mp4"}`;
        const up = await r.db.storage.from(BUCKET).upload(path, bytes, { contentType: mime, upsert: true });
        if (up.error) return json({ error: up.error.message }, 500);
        const signed = await r.db.storage.from(BUCKET).createSignedUrl(path, SIGNED_TTL);
        const started = r.job.started_at ? new Date(r.job.started_at).getTime() : Date.now();
        await r.db
          .from("mq_jobs")
          .update({
            status: "succeeded",
            output_url: signed.data?.signedUrl ?? null,
            output_mime: mime,
            finished_at: new Date().toISOString(),
            latency_ms: Math.min(2_000_000_000, Date.now() - started),
            meta: { ...r.job.meta, stage: "pronto", path },
          })
          .eq("id", r.job.id);
        return json({ ok: true });
      },
    },
  },
});
