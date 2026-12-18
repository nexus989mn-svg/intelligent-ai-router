// A Nexus estuda: partes puras (sem rede), testáveis.

/** Corta um texto em pedaços com um pouco de sobra entre eles, quebrando em parágrafo quando dá. */
export function chunkText(text: string, size = 1200, overlap = 150): string[] {
  const t = text.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
  if (!t) return [];
  if (t.length <= size) return [t];
  const out: string[] = [];
  let i = 0;
  while (i < t.length) {
    let end = Math.min(t.length, i + size);
    if (end < t.length) {
      const para = t.lastIndexOf("\n\n", end);
      const line = t.lastIndexOf("\n", end);
      const cut = para > i + size * 0.5 ? para : line > i + size * 0.5 ? line : end;
      end = cut;
    }
    out.push(t.slice(i, end).trim());
    if (end >= t.length) break;
    i = Math.max(end - overlap, i + 1);
  }
  return out.filter(Boolean);
}

/** Não aprende nada que pareça segredo (chaves, tokens, senhas, cartão). */
export function looksSecret(text: string) {
  return (
    /\b(sk-[A-Za-z0-9_-]{16,}|gsk_[A-Za-z0-9]{16,}|hf_[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{30,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[bp]-[A-Za-z0-9-]{10,}|cfut_[A-Za-z0-9_-]{16,})\b/.test(text) ||
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text) ||
    /\b(senha|password|token|api[_ -]?key)\s*[:=]\s*\S{8,}/i.test(text) ||
    cardLike(text)
  );
}
/** Número de cartão: 15 ou 16 dígitos (em grupos de 4 ou juntos) que passam no Luhn. Telefone não passa. */
function cardLike(text: string) {
  for (const m of text.matchAll(/\b(?:\d{4}[ -]){3}\d{3,4}\b|\b\d{15,16}\b/g)) {
    const d = m[0].replace(/\D/g, "");
    let sum = 0;
    for (let i = 0; i < d.length; i++) {
      let n = Number(d[d.length - 1 - i]);
      if (i % 2) n = n * 2 > 9 ? n * 2 - 9 : n * 2;
      sum += n;
    }
    if (sum % 10 === 0) return true;
  }
  return false;
}

/** Vetor no formato que o Postgres (pgvector) entende. */
export const toVec = (v: number[]) => `[${v.map((x) => (Number.isFinite(x) ? +x.toFixed(6) : 0)).join(",")}]`;

/** Texto que entra no pedido com o que a Nexus lembrou. */
export function recallPrompt(
  knowledge: { title: string; content: string; similarity: number }[],
  examples: { prompt: string; answer: string; similarity: number }[],
) {
  const k = knowledge.filter((x) => x.similarity >= 0.45);
  const e = examples.filter((x) => x.similarity >= 0.6);
  const parts: string[] = [];
  if (k.length)
    parts.push(
      "Material da biblioteca do dono (use se ajudar; não invente o que não está aqui):\n" +
        k.map((x, i) => `[${i + 1}] ${x.title}\n${x.content.slice(0, 1400)}`).join("\n\n"),
    );
  if (e.length)
    parts.push(
      "Exemplos de respostas que o dono aprovou em pedidos parecidos (siga o nível e o jeito, sem copiar):\n" +
        e.map((x) => `Pedido: ${x.prompt.slice(0, 500)}\nResposta aprovada: ${x.answer.slice(0, 1800)}`).join("\n---\n"),
    );
  return parts.join("\n\n");
}

/** Plano do Modo Turbo vindo da IA: aceita JSON puro ou dentro de ```json. */
export function parsePlan(text: string): { titulo: string; tarefa: string; tipo: string }[] {
  const m = /\[[\s\S]*\]/.exec(text.replace(/```json|```/g, ""));
  if (!m) return [];
  try {
    const arr = JSON.parse(m[0]);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((s) => s && typeof s.tarefa === "string" && s.tarefa.trim())
      .slice(0, 4)
      .map((s) => ({
        titulo: String(s.titulo ?? s.tarefa).slice(0, 80),
        tarefa: String(s.tarefa).slice(0, 1500),
        tipo: ["code", "reasoning", "research", "chat"].includes(s.tipo) ? s.tipo : "chat",
      }));
  } catch {
    return [];
  }
}

/** Revisão do Modo Turbo: {"ok": true} ou {"ok": false, "falta": "..."} */
export function parseReview(text: string): { ok: boolean; falta: string } {
  const m = /\{[\s\S]*\}/.exec(text);
  if (m)
    try {
      const j = JSON.parse(m[0]);
      return { ok: j.ok !== false, falta: String(j.falta ?? "").slice(0, 1200) };
    } catch {
      /* cai no texto */
    }
  return { ok: !/\b(falta|faltando|errad|incomplet|corrigir)\b/i.test(text), falta: text.slice(0, 800) };
}

/** Escolha do "melhor de 3": número da melhor resposta (1 a 3). */
export function parsePick(text: string, n: number) {
  const m = /\b([1-9])\b/.exec(text);
  const i = m ? Number(m[1]) : 1;
  return i >= 1 && i <= n ? i - 1 : 0;
}
