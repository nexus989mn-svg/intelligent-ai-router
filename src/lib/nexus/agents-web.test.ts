import { describe, expect, it } from "vitest";
import {
  buildWebContext,
  extractUrls,
  htmlToText,
  isPublicUrl,
  needsWeb,
  parseDuckDuckGo,
} from "./web/web";
import {
  AgentSpecSchema,
  buildAgentSystemPrompt,
  detectAgentRequest,
  normalizeAgentDraft,
  parseJsonLoose,
  parseSkillMarkdown,
  toRawGithub,
} from "./agents/agents";

describe("navegação", () => {
  it("bloqueia endereços internos", () => {
    for (const u of [
      "http://localhost:3000",
      "http://127.0.0.1",
      "http://10.0.0.5/x",
      "http://192.168.1.1",
      "http://169.254.169.254/latest",
      "file:///etc/passwd",
      "http://[::1]/",
      "http://user:pw@site.com",
    ]) {
      expect(isPublicUrl(u), u).toBe(false);
    }
    expect(isPublicUrl("https://pt.wikipedia.org/wiki/Brasil")).toBe(true);
  });

  it("extrai texto útil do HTML", () => {
    const html = `<html><head><title>Barbearia &amp; Cia</title><script>alert(1)</script></head><body><nav>menu</nav><main><h1>Serviços</h1><p>Corte masculino com navalha.</p><ul><li>Barba</li><li>Sobrancelha</li></ul>${"<p>texto longo de exemplo para passar do limite mínimo.</p>".repeat(20)}</main><footer>rodapé</footer></body></html>`;
    const { title, text } = htmlToText(html);
    expect(title).toBe("Barbearia & Cia");
    expect(text).toContain("## Serviços");
    expect(text).toContain("- Barba");
    expect(text).not.toMatch(/alert|menu|rodapé/);
  });

  it("lê resultados do DuckDuckGo e resolve o link real", () => {
    const html = `
      <div class="result"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexemplo.com.br%2Fpagina&rut=x">Exemplo <b>Página</b></a>
      <a class="result__snippet" href="#">Resumo do <b>resultado</b> um</a></div>
      <div class="result"><a class="result__a" href="https://outro.com/a">Outro</a><a class="result__snippet">Resumo dois</a></div>`;
    const r = parseDuckDuckGo(html);
    expect(r).toEqual([
      {
        title: "Exemplo Página",
        url: "https://exemplo.com.br/pagina",
        snippet: "Resumo do resultado um",
        source: "duckduckgo",
      },
      { title: "Outro", url: "https://outro.com/a", snippet: "Resumo dois", source: "duckduckgo" },
    ]);
  });

  it("sabe quando precisa navegar", () => {
    expect(needsWeb("pesquise o preço atual do dólar")).toBe(true);
    expect(needsWeb("resume isso https://site.com/artigo.")).toBe(true);
    expect(needsWeb("me explica o que é uma função recursiva")).toBe(false);
    expect(extractUrls("veja https://a.com/x, e https://a.com/x.")).toEqual(["https://a.com/x"]);
    expect(buildWebContext([{ title: "T", url: "https://a.com", text: "abc" }])).toContain("[1] T");
  });
});

describe("agentes", () => {
  it("entende pedidos de criação de agente", () => {
    expect(detectAgentRequest("cria um agente de atendimento para pizzaria")).toBe(
      "de atendimento para pizzaria",
    );
    expect(detectAgentRequest("preciso de um agente pra clínica odontológica")).toContain(
      "clínica odontológica",
    );
    expect(detectAgentRequest("como funciona um agente de viagens?")).toBeNull();
  });

  it("lê JSON da IA mesmo com texto em volta e chaves em português", () => {
    const raw = parseJsonLoose(
      'Claro! ```json\n{"nome":"Barber Bot","funcao":"Atendente","objetivos":["Agendar"],"regras":"Não inventar preço; Confirmar horário","ferramentas":["internet","imagens"],"skills":["Copywriting PT-BR"]}\n``` pronto',
    );
    const agent = AgentSpecSchema.parse(normalizeAgentDraft(raw, "barbearia"));
    expect(agent.name).toBe("Barber Bot");
    expect(agent.slug).toBe("barber-bot");
    expect(agent.rules).toEqual(["Não inventar preço", "Confirmar horário"]);
    expect(agent.tools).toEqual(["web", "image"]);
    expect(agent.skills).toEqual(["copywriting-pt-br"]);
    const prompt = buildAgentSystemPrompt(agent);
    expect(prompt).toContain("Você é Barber Bot");
    expect(prompt).toContain("Nunca invente preços");
  });

  it("importa SKILL.md e converte links do GitHub", () => {
    expect(toRawGithub("https://github.com/org/repo/blob/main/skills/x/SKILL.md")).toBe(
      "https://raw.githubusercontent.com/org/repo/main/skills/x/SKILL.md",
    );
    expect(toRawGithub("https://exemplo.com/a")).toBeNull();
    const md = `---\nname: atendimento-pet\ndescription: "Atende tutores de pets"\n---\n# Atendimento\n1. Cumprimente pelo nome do pet.\n2. Pergunte a raça e o porte antes de orçar.`;
    expect(parseSkillMarkdown(md)).toMatchObject({
      name: "atendimento-pet",
      description: "Atende tutores de pets",
    });
    expect(parseSkillMarkdown("sem cabeçalho")).toBeNull();
  });
});
