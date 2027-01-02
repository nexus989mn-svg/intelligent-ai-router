// Robô do Kaggle: a Nexus dispara o motor do GitHub, que abre um navegador já logado (cookies salvos)
// e clica "Run All" nos notebooks das duas contas. Sem login, sem captcha.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { dispatchFilm } from "./film.functions";

async function ensureAdmin(context: any) {
  const { requireAdmin } = await import("./security.server");
  await requireAdmin(context);
}

function cookieCount(s?: string): number {
  try {
    const v = JSON.parse(s ?? "");
    const arr = Array.isArray(v) ? v : Array.isArray(v?.cookies) ? v.cookies : [];
    return arr.length;
  } catch {
    return 0;
  }
}

// Mostra o que está configurado (sem expor os cookies em si).
export const kaggleRobotStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const accounts = [
      {
        slug: "kaggle",
        label: "Kaggle (conta 1 — imagem/voz/LLM)",
        user: (process.env.KAGGLE_USER || "").trim() || null,
        cookies: cookieCount(process.env.KAGGLE_COOKIES),
      },
      {
        slug: "kaggle-hd",
        label: "Kaggle HD (conta 2 — voz XTTS/vídeo)",
        user: (process.env.KAGGLE_HD_USER || "").trim() || null,
        cookies: cookieCount(process.env.KAGGLE_HD_COOKIES),
      },
    ];
    return { ready: Boolean(process.env.GITHUB_FILM_TOKEN), accounts };
  });

// Dispara o robô (clica Run All nas contas que tiverem cookies).
export const kaggleRobotStart = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const jobToken = [...crypto.getRandomValues(new Uint8Array(24))]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const { sha256Hex } = await import("@/routes/api/public/film/job");
    const { data: job, error } = await db
      .from("mq_jobs")
      .insert({
        kind: "kaggle_start",
        prompt: "Ligar notebooks do Kaggle (Run All)",
        status: "queued",
        provider_slug: "github-actions",
        model: "kaggle-robot",
        source: "kaggle_robot",
        created_by: ((context as any)?.userId as string) ?? null,
        meta: { stage: "na fila", token_hash: await sha256Hex(jobToken) },
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const d = await dispatchFilm(job.id, jobToken, process.env, fetch, "nexus-kaggle-start.yml");
    if (!d.ok) {
      await db
        .from("mq_jobs")
        .update({ status: "failed", error: d.error, finished_at: new Date().toISOString() })
        .eq("id", job.id);
      throw new Error(d.error);
    }
    return { id: job.id as string };
  });

export const kaggleRobotList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await (supabaseAdmin as any)
      .from("mq_jobs")
      .select("id, status, error, meta, created_at, finished_at")
      .eq("kind", "kaggle_start")
      .order("created_at", { ascending: false })
      .limit(10);
    return { rows: data ?? [] };
  });
