import { describe, expect, it } from "vitest";
import { detectProjectIntent, detectType, planMarkdown, youtubeEmbeds } from "./build-chat.server";
import { parsePlan } from "./build.server";

describe("V24: criar pelo chat", () => {
  it("percebe pedido de site/sistema e não confunde com pergunta", () => {
    expect(detectProjectIntent("cria uma landing page pra barbearia do Zé")).toBe(true);
    expect(detectProjectIntent("faz um sistema de agendamento com painel")).toBe(true);
    expect(detectProjectIntent("como criar um site bom?")).toBe(false);
    expect(detectProjectIntent("me explica o que é um site")).toBe(false);
    expect(detectProjectIntent("cria um texto para o site da barbearia")).toBe(false);
    expect(detectProjectIntent("crie uma página de vendas para meu curso")).toBe(true);
    expect(detectType("sistema de agendamento com login")).toBe("sistema");
    expect(detectType("landing cinematográfica da confeitaria")).toBe("landing");
  });

  it("YouTube: só incorpora (modo privacidade), nunca baixa", () => {
    expect(youtubeEmbeds("veja https://www.youtube.com/watch?v=dQw4w9WgXcQ e https://youtu.be/dQw4w9WgXcQ e https://youtube.com/shorts/abcdefghijk")).toEqual([
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
      "https://www.youtube-nocookie.com/embed/abcdefghijk",
    ]);
  });

  it("plano com mídias (imagem, vídeo no máximo 2, narração) e texto do chat", () => {
    const p = parsePlan(
      JSON.stringify({
        name: "Barbearia X",
        summary: "s",
        steps: [{ title: "Hero", detail: "x", who: "design" }],
        images: [
          { name: "Hero Fundo", kind: "image", prompt: "dark barber shop interior" },
          { name: "v1", kind: "video", prompt: "slow motion haircut" },
          { name: "v2", kind: "video", prompt: "barber tools close-up" },
          { name: "v3", kind: "video", prompt: "third video should be dropped" },
          { name: "narra", kind: "audio", prompt: "Bem-vindo à Barbearia X" },
        ],
      }),
    )!;
    expect(p.images.map((i: { kind: string; name: string }) => `${i.kind}:${i.name}`)).toEqual(["image:hero-fundo", "video:v1", "video:v2", "audio:narra"]);
    const md = planMarkdown(p, "landing", { refs: 2, site: 1 });
    expect(md).toContain("### Barbearia X");
    expect(md).toContain("vídeo: v1");
    expect(md).toContain("2 foto(s) de referência");
  });
});
