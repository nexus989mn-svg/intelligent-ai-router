// Agentes da CODFAX que usam a Nexus como IA. Uma skill marcada com "codfax:<slug>"
// vale só para aquele agente; "codfax:*" vale para todos.
export const CODFAX_AGENTS: { slug: string; name: string; role: string }[] = [
  { slug: "luna", name: "Luna", role: "Diretora de operações" },
  { slug: "growth-scout", name: "Camila", role: "Prospecção" },
  { slug: "growth-scout-2", name: "Júlia", role: "Prospecção" },
  { slug: "sdr", name: "Rafael", role: "Vendas" },
  { slug: "sdr-2", name: "Thiago", role: "Vendas" },
  { slug: "sales", name: "Renata", role: "Propostas" },
  { slug: "marketing", name: "Sofia", role: "Marketing" },
  { slug: "agent-builder", name: "Lucas", role: "Arquiteto de agentes" },
  { slug: "landing-studio", name: "Valentina", role: "Escopo e produto" },
  { slug: "engineering", name: "Pedro", role: "Engenharia" },
  { slug: "web-cinematic", name: "Caio", role: "Sites cinematográficos" },
  { slug: "web-dev", name: "Bianca", role: "Sites e landing pages" },
  { slug: "systems-dev", name: "Igor", role: "Sistemas" },
  { slug: "automation", name: "Bruno", role: "Automação (n8n)" },
  { slug: "success", name: "Larissa", role: "Sucesso do cliente" },
  { slug: "finance", name: "Gustavo", role: "Financeiro" },
  { slug: "qa", name: "Diana", role: "Qualidade" },
];
export const CODFAX_ALL = "codfax:*";
export const codfaxScope = (slug: string) => `codfax:${slug}`;
export const isCodfaxScope = (s: string) => /^codfax:(\*|[a-z0-9-]{2,40})$/.test(s);
/** Cabeçalho que a CODFAX manda em cada chamada: só aceita um slug simples. */
export function agentFromHeader(v: string | null | undefined) {
  const s = (v ?? "").trim().toLowerCase();
  return /^[a-z0-9-]{2,40}$/.test(s) ? s : null;
}
