// Trabalhos que rodam nas máquinas do GitHub (voz, limpeza de amostra, filmes).
// Cada pedido leva um token que só vale para ele; o GitHub não guarda segredo nenhum.
import { dispatchFilm } from "./film.functions";

export function newJobToken() {
  return [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Cria o pedido em mq_jobs e dispara o workflow. Se o disparo falhar, o pedido fica como falhou. */
export async function createGhJob(
  db: any,
  j: { kind: string; prompt: string; model: string; source: string; meta: Record<string, unknown>; workflow: string; createdBy?: string | null },
) {
  // V42: projeto de membro roda na máquina do GitHub DELE (nunca na conta do admin)
  let github: { token: string; repo: string } | null = null;
  if (j.createdBy) {
    const { memberGithub } = await import("./member-github.server");
    const g = await memberGithub(db, j.createdBy);
    if (g === "missing") throw new Error("Ligue o seu GitHub em Minha conta → Máquina do GitHub (tem passo a passo) para criar projetos.");
    if (g !== "admin") github = g;
  }
  const token = newJobToken();
  const { sha256Hex } = await import("@/routes/api/public/film/job");
  const { data: job, error } = await db
    .from("mq_jobs")
    .insert({
      kind: j.kind,
      prompt: j.prompt,
      status: "queued",
      provider_slug: "github-actions",
      model: j.model,
      source: j.source,
      created_by: j.createdBy ?? null,
      meta: { ...j.meta, stage: "na fila", token_hash: await sha256Hex(token) },
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const d = await dispatchFilm(job.id, token, process.env, fetch, github ? "nexus-build.yml" : j.workflow, github);
  if (!d.ok) {
    await db.from("mq_jobs").update({ status: "failed", error: d.error, finished_at: new Date().toISOString() }).eq("id", job.id);
    throw Object.assign(new Error(d.error), { ghJob: true });
  }
  return { id: job.id as string };
}

/** Limpa a amostra de uma voz (só troca se tiver ruído ou som de fundo). Silencioso se faltar o token do GitHub. */
export async function startVoicePrep(db: any, voice: { id: string; name: string; sample_url: string }) {
  if (!process.env.GITHUB_FILM_TOKEN || !voice.sample_url) return null;
  try {
    return await createGhJob(db, {
      kind: "voice_prep",
      prompt: `Limpar amostra: ${voice.name}`,
      model: "demucs",
      source: "voice",
      workflow: "nexus-voice.yml",
      meta: { voice_id: voice.id, voice_name: voice.name, ref_url: voice.sample_url },
    });
  } catch {
    return null;
  }
}

/** Endereço de retorno aceito: http(s) público (n8n etc.), nunca rede interna. */
export function safeCallbackUrl(raw: unknown) {
  try {
    const u = new URL(String(raw ?? ""));
    if (!["https:", "http:"].includes(u.protocol)) return null;
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || h === "0.0.0.0" || h.startsWith("[")) return null;
    const ip = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
    if (ip) {
      const [a, b] = [Number(ip[1]), Number(ip[2])];
      if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127))
        return null;
    }
    return u.toString();
  } catch {
    return null;
  }
}

/** Entrega o resultado no endereço de retorno (ex.: nó Wait do n8n). Sem aviso intermediário. */
export async function deliverCallback(url: string, payload: Record<string, unknown>) {
  try {
    await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  } catch {
    /* o resultado continua salvo na Nexus */
  }
}
