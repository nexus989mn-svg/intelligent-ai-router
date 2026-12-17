// Agentes da Nexus — especialistas por nicho criados pela própria Nexus. Funções puras.
import { z } from "zod";
import { clip, type SkillRow } from "../skills";

export const AGENT_TOOLS = ["web", "image", "voice", "video"] as const;

export const AgentSpecSchema = z.object({
  name: z.string().min(2).max(60),
  slug: z.string().regex(/^[a-z0-9-]{2,60}$/),
  niche: z.string().min(2).max(80),
  role: z.string().min(4).max(160),
  description: z.string().min(10).max(400),
  personality: z.string().min(4).max(400),
  goals: z.array(z.string().min(3).max(240)).min(1).max(8),
  rules: z.array(z.string().min(3).max(240)).min(2).max(15),
  knowledge: z.array(z.string().min(3).max(400)).max(20).default([]),
  workflow: z.array(z.string().min(3).max(240)).max(10).default([]),
  greeting: z.string().min(4).max(400),
  tools: z.array(z.enum(AGENT_TOOLS)).max(4).default([]),
  skills: z.array(z.string().max(60)).max(6).default([]),
  test_questions: z.array(z.string().min(3).max(300)).max(5).default([]),
  /** modelo gratuito fixo deste agente (IA → Modelos); vazio = especialidades / fila normal */
  model: z
    .object({ provider_slug: z.string().min(1).max(60), model_id: z.string().min(1).max(200) })
    .nullable()
    .optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default("#FFD23F"),
});
export type AgentSpec = z.infer<typeof AgentSpecSchema>;

export function slugify(v: string) {
  return v
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Extrai o primeiro objeto JSON de uma resposta de IA (com ou sem ```json). */
export function parseJsonLoose(text: string): any {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)?.[1];
  const src = fenced ?? text;
  const start = src.indexOf("{");
  if (start < 0) throw new Error("sem JSON");
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return JSON.parse(src.slice(start, i + 1));
    }
  }
  throw new Error("JSON incompleto");
}

/** Normaliza o que a IA devolveu (aceita nomes em português) antes de validar. */
export function normalizeAgentDraft(raw: any, fallbackRequest: string): unknown {
  const pick = (...keys: string[]) => keys.map((k) => raw?.[k]).find((v) => v != null);
  const arr = (v: any) =>
    Array.isArray(v)
      ? v.map((x) => String(typeof x === "string" ? x : (x?.text ?? x?.name ?? JSON.stringify(x))))
      : typeof v === "string"
        ? v
            .split(/\n|;/)
            .map((s) => s.replace(/^[-*\d.)\s]+/, "").trim())
            .filter(Boolean)
        : [];
  const name = String(pick("name", "nome") ?? "Agente").slice(0, 60);
  const tools = arr(pick("tools", "ferramentas"))
    .map((t) => t.toLowerCase())
    .map((t) =>
      /web|internet|pesquis|naveg/.test(t)
        ? "web"
        : /imag|arte|foto/.test(t)
          ? "image"
          : /voz|audio|áudio|tts/.test(t)
            ? "voice"
            : /v[ií]deo/.test(t)
              ? "video"
              : t,
    );
  const niche = String(pick("niche", "nicho") ?? fallbackRequest).slice(0, 80);
  const role = String(pick("role", "funcao", "função", "papel") ?? "Especialista").slice(0, 160);
  const descRaw = String(pick("description", "descricao", "descrição") ?? "").trim();
  const goals = arr(pick("goals", "objetivos")).slice(0, 8);
  const rules = arr(pick("rules", "regras")).slice(0, 15);
  // Defaults seguros quando a IA esquece campos: o agente nunca é recusado por detalhe.
  const baseRules = [
    "Seja claro, educado e objetivo",
    "Não invente informações que não foram fornecidas",
  ];
  return {
    name,
    slug:
      slugify(String(pick("slug") ?? name)) || slugify(fallbackRequest).slice(0, 40) || "agente",
    niche: niche.length >= 2 ? niche : "geral",
    role: role.length >= 4 ? role : "Especialista do nicho",
    description: (descRaw.length >= 10 ? descRaw : `${name} — ${role} para ${niche}`).slice(0, 400),
    personality: String(
      pick("personality", "personalidade", "tom") ?? "Cordial, objetivo e profissional",
    ).slice(0, 400),
    goals: goals.length ? goals : [`Atender bem clientes de ${niche}`],
    rules:
      rules.length >= 2 ? rules : [...rules, ...baseRules].slice(0, Math.max(2, rules.length + 2)),
    knowledge: arr(pick("knowledge", "conhecimento", "conhecimentos")).slice(0, 20),
    workflow: arr(pick("workflow", "fluxo", "passos", "etapas")).slice(0, 10),
    greeting: String(
      pick("greeting", "saudacao", "saudação", "mensagem_inicial") ??
        `Olá! Sou ${name}. Como posso ajudar?`,
    ).slice(0, 400),
    tools: [...new Set(tools.filter((t) => (AGENT_TOOLS as readonly string[]).includes(t)))].slice(
      0,
      4,
    ),
    skills: arr(pick("skills", "skills_needed", "habilidades"))
      .map((s) => slugify(s))
      .filter(Boolean)
      .slice(0, 6),
    test_questions: arr(pick("test_questions", "perguntas_teste", "testes")).slice(0, 5),
    color: /^#[0-9a-f]{6}$/i.test(String(raw?.color)) ? raw.color : "#FFD23F",
  };
}

export function buildAgentSystemPrompt(agent: AgentSpec, skills: SkillRow[] = [], budget = 7000) {
  const parts = [
    `Você é ${agent.name}, ${agent.role} (nicho: ${agent.niche}). Você foi criado pela Nexus IA.`,
    `Personalidade e tom: ${agent.personality}`,
    `Objetivos:\n${agent.goals.map((g) => `- ${g}`).join("\n")}`,
    `Regras (obrigatórias):\n${agent.rules.map((r) => `- ${r}`).join("\n")}\n- Nunca invente preços, horários, endereços, telefones ou resultados que não foram informados.\n- Responda no idioma do usuário (padrão: português do Brasil).`,
    agent.workflow.length
      ? `Como conduzir o atendimento:\n${agent.workflow.map((w, i) => `${i + 1}. ${w}`).join("\n")}`
      : "",
    agent.knowledge.length
      ? `Conhecimento do nicho:\n${agent.knowledge.map((k) => `- ${k}`).join("\n")}`
      : "",
  ].filter(Boolean);
  if (skills.length) {
    const per = Math.floor(budget / skills.length);
    parts.push("Skills deste agente:");
    for (const s of skills) parts.push(`### ${s.name}\n${clip(s.instructions, per)}`);
  }
  return parts.join("\n\n");
}

/** O usuário pediu para criar um agente? Devolve a descrição do agente pedido. */
export function detectAgentRequest(text: string): string | null {
  const m =
    /\b(cri[ae]r?|mont[ae]r?|fa[çz]a|fazer|gere|gerar|construa|construir|preciso de)\b[^.\n]{0,30}\b(um|uma|o|a)?\s*agentes?\b([\s\S]*)/i.exec(
      text,
    );
  if (!m) return null;
  const rest = (m[3] ?? "").replace(/^[\s:,-]+/, "").trim();
  return rest.length >= 4 ? rest.slice(0, 1500) : text.slice(0, 1500);
}

/** Converte link do GitHub para o arquivo bruto. */
export function toRawGithub(url: string): string | null {
  const u = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/.exec(url);
  if (u) return `https://raw.githubusercontent.com/${u[1]}/${u[2]}/${u[3]}/${u[4]}`;
  if (/^https:\/\/raw\.githubusercontent\.com\//.test(url)) return url;
  return null;
}

/** Lê um SKILL.md (frontmatter name/description + corpo). */
export function parseSkillMarkdown(
  text: string,
): { name: string; description: string; body: string } | null {
  const m = /^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/.exec(text.trim());
  if (!m) return null;
  const get = (k: string) =>
    new RegExp(`^${k}:\\s*(.*)$`, "m")
      .exec(m[1])?.[1]
      ?.trim()
      .replace(/^["']|["']$/g, "") ?? "";
  const name = get("name");
  const body = m[2].trim();
  if (!name || body.length < 40) return null;
  return { name, description: get("description"), body };
}
