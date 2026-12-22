// A Nexus estuda (servidor): lembra da biblioteca e dos exemplos aprovados, aprende com cada resposta
// e monta o placar de qual modelo vai melhor em cada tipo de tarefa.
// Embeddings: Cloudflare Workers AI (@cf/baai/bge-m3, 1024 dimensões), com a conta já configurada.
// Tudo aqui é "aditivo": se faltar a tabela (SQL do V16) ou o Cloudflare falhar, a Nexus segue normal.
import { chunkText, looksSecret, recallPrompt, toVec } from "./study";

const EMB_MODEL = "@cf/baai/bge-m3";

function cf() {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  return account && token ? { account, token } : null;
}

/** Vetores de significado de até 50 textos por vez. null se o Cloudflare não respondeu. */
export async function embed(texts: string[]): Promise<number[][] | null> {
  // membro nunca usa a conta Cloudflare do admin: a busca cai na procura por palavras
  const { isMemberCall } = await import("./access.server");
  if (isMemberCall()) return null;
  const c = cf();
  if (!c || !texts.length) return null;
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 50) {
    const batch = texts.slice(i, i + 50).map((t) => t.slice(0, 2000));
    try {
      const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${c.account}/ai/run/${EMB_MODEL}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ text: batch }),
      });
      if (!r.ok) return null;
      const j: any = await r.json();
      const data = j?.result?.data;
      if (!Array.isArray(data) || data.length !== batch.length) return null;
      out.push(...data);
    } catch {
      return null;
    }
  }
  return out;
}

/** PDF, Word e outros → texto (Cloudflare toMarkdown). */
export async function fileToText(name: string, bytes: Uint8Array, mime: string): Promise<string | null> {
  const c = cf();
  if (!c) return null;
  const form = new FormData();
  form.append("files", new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime || "application/octet-stream" }), name);
  try {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${c.account}/ai/tomarkdown`, {
      method: "POST",
      headers: { Authorization: `Bearer ${c.token}` },
      body: form,
    });
    if (!r.ok) return null;
    const j: any = await r.json();
    const d = j?.result?.[0]?.data ?? j?.result?.data;
    return typeof d === "string" ? d : null;
  } catch {
    return null;
  }
}

/** Dá o vetor de significado a até 25 trechos da biblioteca que ainda não têm (roda junto com as buscas). */
export async function embedMissing(admin: any, limit = 25) {
  const { data } = await admin.from("nexus_knowledge").select("id, title, content").is("embedding", null).limit(limit);
  const rows = (data ?? []) as { id: string; title: string; content: string }[];
  if (!rows.length) return 0;
  const vecs = await embed(rows.map((r) => `${r.title}\n${r.content}`));
  if (!vecs) return 0;
  let n = 0;
  for (const [i, r] of rows.entries()) {
    const { error } = await admin.from("nexus_knowledge").update({ embedding: toVec(vecs[i]!) }).eq("id", r.id);
    if (!error) n++;
  }
  return n;
}

/** O que a Nexus lembra para este pedido: trechos da biblioteca + exemplos aprovados. */
export async function recall(admin: any, query: string, opts: { library?: boolean; examples?: boolean } = {}) {
  const q = query.trim().slice(0, 2000);
  if (q.length < 3) return { text: "", emb: null as number[] | null, used: 0 };
  const e = await embed([q]);
  if (!e) {
    if (opts.library === false) return { text: "", emb: null, used: 0 };
    // V39: antes era "\\p{L}" (barra dupla) e a busca por palavras nunca achava nada
    const terms = [...new Set(q.toLocaleLowerCase("pt-BR").match(/[\p{L}\p{N}_-]{3,}/gu) ?? [])].slice(0, 6);
    if (!terms.length) return { text: "", emb: null, used: 0 };
    const filters = terms.map((t) => {
      const safe = t.replace(/[%,()]/g, "");
      return `content.ilike.%${safe}%,title.ilike.%${safe}%`;
    }).join(",");
    const result = await admin.from("nexus_knowledge").select("source, ref, title, content").or(filters).limit(30);
    const rows = (result?.data ?? []) as any[];
    const scored = rows.map((row) => ({ ...row, similarity: terms.reduce((n, t) => n + ((`${row.title} ${row.content}`).toLocaleLowerCase("pt-BR").includes(t) ? 1 : 0), 0) / terms.length }))
      .filter((row) => row.similarity > 0).sort((x, y) => y.similarity - x.similarity).slice(0, 5);
    const text = recallPrompt(scored, []);
    return { text, emb: null, used: scored.length };
  }
  const vec = toVec(e[0]!);
  // V39: trechos guardados sem vetor (skills, estudos) nunca eram achados pela busca por significado: completa aos poucos
  await embedMissing(admin).catch(() => undefined);
  const [k, x] = await Promise.all([
    opts.library === false
      ? Promise.resolve({ data: [] })
      : admin.rpc("nexus_match_knowledge", { q: vec, k: 5 }).then((r: any) => r, () => ({ data: [] })),
    // V42: exemplos vêm das conversas do admin; membro nunca recebe (examples: false)
    opts.examples === false
      ? Promise.resolve({ data: [] })
      : admin.rpc("nexus_match_examples", { q: vec, k: 2, min_score: 1 }).then((r: any) => r, () => ({ data: [] })),
  ]);
  const knowledge = (k?.data ?? []) as any[];
  const examples = (x?.data ?? []) as any[];
  const text = recallPrompt(knowledge, examples);
  return { text, emb: e[0]!, used: text ? knowledge.length + examples.length : 0 };
}

/** Guarda a resposta como exemplo (nota 0). Sobe com o uso: seguiu a conversa +1, gostei +2. */
export async function learnFromAnswer(
  admin: any,
  a: {
    conversationId: string;
    messageId: number;
    task: string;
    prompt: string;
    answer: string;
    provider?: string | null;
    model?: string | null;
    emb?: number[] | null;
  },
) {
  try {
    if (!a.prompt.trim() || !a.answer.trim()) return;
    if (looksSecret(a.prompt) || looksSecret(a.answer)) return; // segredo não vira aprendizado
    const emb = a.emb ?? (await embed([a.prompt]))?.[0] ?? null;
    await admin.from("nexus_examples").upsert(
      {
        conversation_id: a.conversationId,
        message_id: a.messageId,
        task: a.task || "chat",
        prompt: a.prompt.slice(0, 4000),
        answer: a.answer.slice(0, 8000),
        provider_slug: a.provider ?? null,
        model: a.model ?? null,
        embedding: emb ? toVec(emb) : null,
      },
      { onConflict: "message_id", ignoreDuplicates: true },
    );
  } catch {
    /* aprendizado nunca quebra o chat */
  }
}

/** O dono seguiu a conversa sem refazer: as respostas anteriores foram aceitas (+1). */
export async function acceptPrevious(admin: any, conversationId: string) {
  try {
    const { data } = await admin
      .from("nexus_examples")
      .select("id, score")
      .eq("conversation_id", conversationId)
      .eq("accepted", false)
      .is("vote", null);
    for (const r of data ?? [])
      await admin.from("nexus_examples").update({ accepted: true, score: r.score + 1 }).eq("id", r.id);
  } catch {
    /* aditivo */
  }
}

/** Resposta refeita: conta como ruim (-1) antes de sumir do histórico. */
export async function penalize(admin: any, messageIds: number[]) {
  try {
    if (!messageIds.length) return;
    const { data } = await admin.from("nexus_examples").select("id, score").in("message_id", messageIds);
    for (const r of data ?? [])
      await admin.from("nexus_examples").update({ score: r.score - 1, accepted: true }).eq("id", r.id);
  } catch {
    /* aditivo */
  }
}

/** Gostei (+2) / não gostei (-3), uma vez por resposta. */
export async function vote(admin: any, messageId: number, v: "up" | "down") {
  const { data } = await admin.from("nexus_examples").select("id, score, vote").eq("message_id", messageId).maybeSingle();
  if (!data) return false;
  const base = data.score - (data.vote === "up" ? 2 : data.vote === "down" ? -3 : 0);
  await admin
    .from("nexus_examples")
    .update({ vote: v, accepted: true, score: base + (v === "up" ? 2 : -3) })
    .eq("id", data.id);
  return true;
}

/** Placar: o modelo que mais acertou neste tipo de tarefa (null se ainda não tem dados). */
export async function bestModel(admin: any, task: string) {
  try {
    const { data } = await admin.rpc("nexus_best_model", { t: task || "chat" });
    const r = (data ?? [])[0];
    return r?.provider_slug && r?.model ? { provider_slug: r.provider_slug, model_id: r.model } : null;
  } catch {
    return null;
  }
}

/** Coloca um texto na biblioteca (troca a versão anterior do mesmo arquivo/skill). */
export async function indexDoc(admin: any, d: { source: string; ref: string; title: string; text: string }) {
  const chunks = chunkText(d.text).slice(0, 400);
  if (!chunks.length) return { chunks: 0, semantic: false };
  // O embedding é opcional: falha do serviço externo não pode impedir salvar a biblioteca.
  const embs = await embed(chunks.map((c) => `${d.title}\\n${c}`));
  const rows = chunks.map((content, i) => ({
    source: d.source,
    ref: d.ref,
    chunk: i,
    title: d.title.slice(0, 200),
    content,
    embedding: embs?.[i] ? toVec(embs[i]) : null,
  }));
  const del = await admin.from("nexus_knowledge").delete().eq("source", d.source).eq("ref", d.ref);
  if (del.error) throw new Error(del.error.message);
  for (let i = 0; i < rows.length; i += 50) {
    const { error } = await admin.from("nexus_knowledge").insert(rows.slice(i, i + 50));
    if (error) throw new Error(error.message);
  }
  return { chunks: rows.length, semantic: !!embs };
}

/** Estuda tudo: todas as skills e as conversas antigas que ainda não viraram exemplo. */
export async function studyEverything(admin: any) {
  let skills = 0;
  let pairs = 0;
  const { data: rows } = await admin.from("nexus_skills").select("slug, name, description, instructions, enabled");
  for (const s of rows ?? []) {
    if (!s.enabled) continue;
    await indexDoc(admin, { source: "skill", ref: s.slug, title: `Skill: ${s.name}`, text: `${s.description}\n\n${s.instructions}` });
    skills++;
  }
  const { data: msgs } = await admin
    .from("nexus_messages")
    .select("id, conversation_id, role, content, meta")
    .order("id", { ascending: true })
    .limit(2000);
  const list = (msgs ?? []) as any[];
  for (let i = 1; i < list.length; i++) {
    const a = list[i];
    const u = list[i - 1];
    if (a.role !== "assistant" || u.role !== "user" || a.conversation_id !== u.conversation_id || !a.meta?.ok) continue;
    await learnFromAnswer(admin, {
      conversationId: a.conversation_id,
      messageId: a.id,
      task: a.meta?.specialty ?? "chat",
      prompt: String(u.content ?? ""),
      answer: String(a.content ?? ""),
      provider: a.meta?.provider,
      model: a.meta?.model,
    });
    pairs++;
  }
  return { skills, pairs };
}
