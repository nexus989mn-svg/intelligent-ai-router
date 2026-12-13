// Criador de agentes da Nexus (server-only).
// 1) pesquisa o nicho na internet  2) gera o agente  3) liga skills existentes,
// busca skills públicas (SKILL.md no GitHub) ou escreve skills novas
// 4) testa o agente com perguntas simuladas e corrige uma vez.
// Skills buscadas ou criadas entram DESLIGADAS para revisão.
import {
  AgentSpecSchema,
  buildAgentSystemPrompt,
  normalizeAgentDraft,
  parseJsonLoose,
  parseSkillMarkdown,
  slugify,
  toRawGithub,
  type AgentSpec,
} from "./agents";
import { scoreSkill, type SkillRow } from "../skills";

type Step = { at: string; step: string; detail: string };

async function llm(admin: any, system: string, user: string, maxTokens = 1800, temperature = 0.4) {
  const { runGateway } = await import("../gateway");
  const r = await runGateway(admin, {
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    max_tokens: maxTokens,
    temperature,
  });
  if (!r.ok) throw new Error(r.error);
  return r.text;
}

export interface SkillProposal {
  slug: string;
  name: string;
  description: string;
  instructions: string;
  triggers: string[];
  origin: "web" | "nexus-gerada";
  source?: string;
}

/** Procura SKILL.md públicos no GitHub sobre o tema. */
export async function searchPublicSkills(topic: string, max = 4) {
  const { webSearch, readPage } = await import("../web/browse.server");
  const found: { name: string; description: string; body: string; url: string }[] = [];
  for (const q of [
    `SKILL.md ${topic} site:github.com`,
    `"SKILL.md" ${topic} claude skill github`,
  ]) {
    const { results } = await webSearch(q, 8);
    for (const r of results) {
      if (found.length >= max) break;
      const raw =
        toRawGithub(r.url) ??
        (/github\.com\/[^/]+\/[^/]+\/tree\//.test(r.url)
          ? toRawGithub(r.url.replace("/tree/", "/blob/") + "/SKILL.md")
          : null);
      if (!raw || found.some((f) => f.url === raw)) continue;
      const page = await readPage(raw, 40_000);
      const parsed = page.ok ? parseSkillMarkdown(page.text) : null;
      if (parsed) found.push({ ...parsed, url: raw });
    }
    if (found.length >= max) break;
  }
  return found;
}

export async function importSkillFromUrl(url: string): Promise<SkillProposal> {
  const { readPage } = await import("../web/browse.server");
  const raw = toRawGithub(url) ?? url;
  const page = await readPage(raw, 60_000);
  if (!page.ok) throw new Error(page.error ?? "não consegui abrir o link");
  const parsed = parseSkillMarkdown(page.text);
  if (!parsed)
    throw new Error("o link não parece um SKILL.md (precisa de cabeçalho com name e description)");
  return {
    slug: slugify(parsed.name),
    name: parsed.name.slice(0, 80),
    description: parsed.description.slice(0, 400),
    instructions: parsed.body.slice(0, 60_000),
    triggers: [],
    origin: "web",
    source: raw,
  };
}

/** A Nexus escreve uma skill nova sobre o tema (com pesquisa opcional). */
export async function writeSkillWithAI(
  admin: any,
  topic: string,
  research = "",
): Promise<SkillProposal> {
  const text = await llm(
    admin,
    "Você escreve SKILLS: pacotes de instruções práticas, em português do Brasil, para uma IA seguir. Responda SOMENTE JSON.",
    [
      `Tema da skill: ${topic}`,
      research
        ? `Pesquisa recente (use só o que for útil e confiável):\n${research.slice(0, 6000)}`
        : "",
      'Formato: {"name":"...","description":"uma frase","triggers":["5 a 10 palavras-chave em português"],"instructions":"passo a passo numerado, regras do que NÃO fazer, critérios de qualidade e exemplos curtos. 150 a 600 palavras."}',
      "Nunca inclua dados inventados (preços, estatísticas, nomes de empresas).",
    ]
      .filter(Boolean)
      .join("\n\n"),
    1800,
    0.4,
  );
  const j = parseJsonLoose(text);
  const instructions = String(j.instructions ?? j.instrucoes ?? "").trim();
  if (instructions.length < 80) throw new Error("skill gerada muito curta");
  const name = String(j.name ?? j.nome ?? topic).slice(0, 80);
  return {
    slug: slugify(name),
    name,
    description: String(j.description ?? j.descricao ?? "").slice(0, 400),
    instructions: instructions.slice(0, 20_000),
    triggers: (Array.isArray(j.triggers) ? j.triggers : [])
      .map((t: any) => String(t).slice(0, 60))
      .slice(0, 12),
    origin: "nexus-gerada",
  };
}

export async function draftAgent(admin: any, request: string, opts: { research?: boolean } = {}) {
  const steps: Step[] = [];
  const log = (step: string, detail: string) =>
    steps.push({ at: new Date().toISOString(), step, detail });

  // 1) pesquisa do nicho
  let research = "";
  let sources: { title: string; url: string }[] = [];
  if (opts.research !== false) {
    try {
      const { researchWeb } = await import("../web/browse.server");
      const { buildWebContext } = await import("../web/web");
      const r = await researchWeb(`${request} atendimento boas práticas dúvidas frequentes`, {
        pages: 2,
      });
      research = buildWebContext(r.pages, 2500);
      sources = r.pages.map((p) => ({ title: p.title, url: p.url }));
      log(
        "pesquisa",
        r.pages.length
          ? `${r.pages.length} fonte(s) lidas (${r.engine})`
          : "nenhuma fonte encontrada",
      );
    } catch (e: any) {
      log("pesquisa", `indisponível: ${String(e?.message ?? e).slice(0, 120)}`);
    }
  }

  // 2) geração do agente
  const { loadSkills } = await import("../skills.server");
  const allSkills = await loadSkills(admin);
  const catalog = allSkills
    .filter((s) => s.enabled)
    .map((s) => `${s.slug}: ${s.description || s.name}`)
    .join("\n");
  const sys =
    "Você é a arquiteta de agentes da Nexus IA. Crie agentes especialistas completos e práticos para qualquer nicho. Responda SOMENTE um objeto JSON válido, sem comentários.";
  const prompt = [
    `Pedido do usuário: ${request}`,
    research
      ? `Pesquisa sobre o nicho (use o que for útil; não copie dados não confirmados):\n${research}`
      : "",
    `Skills que já existem (use o slug exato quando servir):\n${catalog || "(nenhuma)"}`,
    `Formato JSON:
{"name":"nome curto do agente","slug":"kebab-case","niche":"nicho","role":"função em 1 frase","description":"o que ele faz (1-2 frases)","personality":"tom de voz","goals":["3 a 5 objetivos"],"rules":["5 a 10 regras práticas, incluindo o que NÃO fazer"],"knowledge":["5 a 12 conhecimentos específicos do nicho"],"workflow":["passos de como conduzir uma conversa típica"],"greeting":"primeira mensagem do agente","tools":["web","image","voice","video" — só as úteis],"skills":["slugs de skills existentes OU nomes curtos de skills que faltam"],"test_questions":["3 perguntas realistas de um cliente desse nicho"],"color":"#RRGGBB"}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  let agent: AgentSpec | null = null;
  let lastErr = "";
  for (let attempt = 1; attempt <= 2 && !agent; attempt++) {
    try {
      const text = await llm(
        admin,
        sys,
        attempt === 1
          ? prompt
          : `${prompt}\n\nA resposta anterior foi inválida (${lastErr}). Devolva SOMENTE o JSON completo.`,
        2600,
        0.5,
      );
      agent = AgentSpecSchema.parse(normalizeAgentDraft(parseJsonLoose(text), request));
    } catch (e: any) {
      lastErr = String(e?.message ?? e).slice(0, 200);
    }
  }
  if (!agent) throw new Error(`Não consegui montar o agente: ${lastErr}`);
  log("agente", `${agent.name} · ${agent.goals.length} objetivos · ${agent.rules.length} regras`);

  // 3) skills: existentes → públicas na web → escritas pela Nexus
  const existing = new Map(allSkills.map((s) => [s.slug, s]));
  const linked: string[] = [];
  const missing: string[] = [];
  for (const s of agent.skills) {
    if (existing.has(s)) linked.push(s);
    else missing.push(s);
  }
  // também liga skills existentes que combinam com o nicho
  for (const s of allSkills.filter((x) => x.enabled && !linked.includes(x.slug))) {
    if (scoreSkill(s, `${agent.niche} ${agent.description}`) >= 4 && linked.length < 4)
      linked.push(s.slug);
  }
  const proposals: SkillProposal[] = [];
  for (const need of missing.slice(0, 2)) {
    const topic = `${need.replace(/-/g, " ")} para ${agent.niche}`;
    try {
      const publicOnes = await searchPublicSkills(topic, 1);
      if (publicOnes[0]) {
        const p = publicOnes[0];
        proposals.push({
          slug: slugify(p.name),
          name: p.name,
          description: p.description,
          instructions: p.body.slice(0, 60_000),
          triggers: [],
          origin: "web",
          source: p.url,
        });
        log("skill", `encontrada na web: ${p.name}`);
        continue;
      }
    } catch {
      /* segue para escrever */
    }
    try {
      const written = await writeSkillWithAI(admin, topic, research);
      proposals.push(written);
      log("skill", `escrita pela Nexus: ${written.name}`);
    } catch (e: any) {
      log("skill", `não consegui criar "${need}": ${String(e?.message ?? e).slice(0, 100)}`);
    }
  }
  agent = {
    ...agent,
    skills: [...new Set([...linked, ...proposals.map((p) => p.slug)])].slice(0, 6),
  };

  // 4) autoteste e correção
  const tests: { question: string; answer: string }[] = [];
  const skillRows: SkillRow[] = [
    ...linked.map((s) => existing.get(s)!).filter(Boolean),
    ...proposals.map((p) => ({
      slug: p.slug,
      name: p.name,
      description: p.description,
      triggers: p.triggers,
      instructions: p.instructions,
      applies_to: ["chat"],
      enabled: true,
    })),
  ];
  const system = buildAgentSystemPrompt(agent, skillRows, 5000);
  for (const q of agent.test_questions.slice(0, 3)) {
    try {
      tests.push({ question: q, answer: (await llm(admin, system, q, 700, 0.6)).slice(0, 2000) });
    } catch {
      /* teste opcional */
    }
  }
  let review = { score: 0, issues: [] as string[] };
  if (tests.length) {
    try {
      const verdict = parseJsonLoose(
        await llm(
          admin,
          "Você avalia agentes de IA com rigor. Responda SOMENTE JSON.",
          `Agente: ${JSON.stringify({ role: agent.role, rules: agent.rules, goals: agent.goals })}\n\nConversas de teste:\n${tests
            .map((t, i) => `${i + 1}. Cliente: ${t.question}\nAgente: ${t.answer}`)
            .join(
              "\n\n",
            )}\n\nFormato: {"score":0-10,"issues":["problemas concretos: regra quebrada, informação inventada, tom errado, resposta vaga"],"new_rules":["regras extras que corrigiriam os problemas"]}`,
          900,
          0.2,
        ),
      );
      review = {
        score: Number(verdict.score) || 0,
        issues: (verdict.issues ?? []).map(String).slice(0, 6),
      };
      const extra = (verdict.new_rules ?? []).map(String).filter((r: string) => r.length > 3);
      if (review.score < 8 && extra.length) {
        agent = { ...agent, rules: [...agent.rules, ...extra].slice(0, 15) };
        log(
          "correção",
          `${extra.length} regra(s) adicionada(s) após o teste (nota ${review.score}/10)`,
        );
      } else log("teste", `nota ${review.score}/10`);
    } catch {
      log("teste", "avaliação indisponível");
    }
  }

  return { agent, proposals, linkedSkills: linked, tests, review, sources, steps };
}
