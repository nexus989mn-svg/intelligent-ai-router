// Skills da Nexus: escolha automática por gatilhos + montagem do prompt de sistema.
// Puro (sem rede) para ser testável. Skills só ACRESCENTAM instruções: nunca removem
// ferramentas, provedores ou comportamentos que a Nexus já tem.

export interface SkillRow {
  slug: string;
  name: string;
  description: string;
  category?: string;
  triggers: string[];
  instructions: string;
  applies_to: string[];
  enabled: boolean;
}

export function normalize(text: string) {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Pontua cada skill pelo texto do pedido. Gatilho de várias palavras vale mais. */
export function scoreSkill(skill: SkillRow, text: string): number {
  const hay = ` ${normalize(text).replace(/[^a-z0-9#.+ ]+/g, " ")} `;
  let score = 0;
  for (const raw of skill.triggers ?? []) {
    const t = normalize(raw).trim();
    if (!t) continue;
    const re = new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`);
    if (re.test(hay)) score += t.includes(" ") ? 3 : 2;
  }
  // o nome da skill citado explicitamente ganha prioridade máxima
  if (
    hay.includes(` ${normalize(skill.slug).replace(/-/g, " ")} `) ||
    hay.includes(normalize(skill.name))
  )
    score += 6;
  return score;
}

export function pickSkills(
  skills: SkillRow[],
  text: string,
  opts: { scope: string; max?: number; forced?: string[] },
) {
  const usable = skills.filter((s) => s.enabled && (s.applies_to ?? []).includes(opts.scope));
  const forced = usable.filter((s) => opts.forced?.includes(s.slug));
  const auto = usable
    .filter((s) => !opts.forced?.includes(s.slug))
    .map((s) => ({ s, score: scoreSkill(s, text) }))
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.s);
  return [...forced, ...auto].slice(0, opts.max ?? 2);
}

/** Skills de um agente da CODFAX: as marcadas para ele (ou para todos) entram sempre,
 *  mais as da API que o texto acionar. Poucas e curtas, para gastar poucos tokens. */
export function pickAgentSkills(skills: SkillRow[], text: string, agent: string, max = 2) {
  const mine = (s: SkillRow) =>
    (s.applies_to ?? []).includes(`codfax:${agent}`) || (s.applies_to ?? []).includes("codfax:*");
  const usable = skills.filter((s) => s.enabled);
  const own = usable
    .filter(mine)
    .map((s) => ({ s, score: scoreSkill(s, text) + ((s.applies_to ?? []).includes(`codfax:${agent}`) ? 1 : 0) }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.s);
  const api = usable
    .filter((s) => !mine(s) && (s.applies_to ?? []).includes("api"))
    .map((s) => ({ s, score: scoreSkill(s, text) }))
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.s);
  return [...own, ...api].slice(0, max);
}

/** Corta instruções longas sem quebrar no meio de uma linha. */
export function clip(text: string, max: number) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const nl = cut.lastIndexOf("\n");
  return `${cut.slice(0, nl > max * 0.6 ? nl : max)}\n[…instruções resumidas por limite de contexto]`;
}

export const NEXUS_PERSONA = [
  "Você é a Nexus IA, a inteligência central da TW Design Studio, representada pelo mascote Nexo.",
  "Responda no idioma do usuário (padrão: português do Brasil), de forma direta, calorosa e útil.",
  "Seja honesta: se não souber ou não puder fazer algo, diga claramente e ofereça o melhor caminho.",
  "Nunca invente dados, preços, contatos, números ou fontes.",
  "Use markdown simples (títulos curtos, listas, blocos de código) quando ajudar a leitura.",
].join(" ");

export function buildSkillSystemPrompt(
  selected: SkillRow[],
  opts: { persona?: boolean; budget?: number } = {},
) {
  const parts: string[] = [];
  if (opts.persona !== false) parts.push(NEXUS_PERSONA);
  if (selected.length) {
    const per = Math.floor((opts.budget ?? 9000) / selected.length);
    parts.push("Skills ativas para este pedido (siga as instruções delas quando se aplicarem):");
    for (const s of selected) parts.push(`### Skill: ${s.name}\n${clip(s.instructions, per)}`);
  }
  return parts.join("\n\n");
}
