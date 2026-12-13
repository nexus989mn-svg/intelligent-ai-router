import { describe, expect, it } from "vitest";
import {
  anthropicToOpenAI,
  openAIResultToAnthropic,
  openAISseToAnthropic,
} from "./anthropic-compat";
import { pickSkills, scoreSkill, buildSkillSystemPrompt, clip, type SkillRow } from "./skills";
import {
  buildImagePrompt,
  colorName,
  missingFromSvg,
  playbookFor,
  NO_TEXT_RULE,
} from "./design/skills";
import { buildArgs } from "./media/voice-clone-hf.server";
import { bufferedToSse } from "./gateway";
import type { DesignSpec } from "./design/brief";

const skill = (p: Partial<SkillRow>): SkillRow => ({
  slug: "s",
  name: "S",
  description: "",
  triggers: [],
  instructions: "faça x",
  applies_to: ["chat"],
  enabled: true,
  ...p,
});

describe("API no formato do Claude", () => {
  it("converte system, texto, imagem e ferramentas", () => {
    const r = anthropicToOpenAI({
      model: "claude-sonnet-4",
      system: "seja breve",
      max_tokens: 100,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "olá" },
            { type: "image", source: { type: "base64", media_type: "image/png", data: "AAA" } },
          ],
        },
        {
          role: "assistant",
          content: [{ type: "tool_use", id: "t1", name: "hora", input: { tz: "BR" } }],
        },
        { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "21:00" }] },
      ],
      tools: [
        {
          name: "hora",
          description: "hora atual",
          input_schema: { type: "object", properties: {} },
        },
      ],
    });
    expect(r.model).toBeUndefined(); // claude-* → automático
    expect(r.messages[0]).toEqual({ role: "system", content: "seja breve" });
    expect(Array.isArray(r.messages[1].content)).toBe(true);
    expect((r.messages[1].content as any)[1].image_url.url).toBe("data:image/png;base64,AAA");
    expect(r.messages[2].tool_calls?.[0].function).toEqual({
      name: "hora",
      arguments: '{"tz":"BR"}',
    });
    expect(r.messages[3]).toMatchObject({ role: "tool", tool_call_id: "t1", content: "21:00" });
    expect(r.tools?.[0].function.name).toBe("hora");
    expect(r.tool_choice).toBe("auto");
  });

  it("devolve resposta com blocos de texto e tool_use", () => {
    const m = openAIResultToAnthropic({
      text: "oi",
      model: "nexus-auto",
      toolCalls: [{ id: "c1", function: { name: "f", arguments: '{"a":1}' } }],
      usage: { prompt_tokens: 3, completion_tokens: 2 },
    });
    expect(m.content).toEqual([
      { type: "text", text: "oi" },
      { type: "tool_use", id: "c1", name: "f", input: { a: 1 } },
    ]);
    expect(m.stop_reason).toBe("tool_use");
    expect(m.usage).toEqual({ input_tokens: 3, output_tokens: 2 });
  });

  it("transforma o streaming OpenAI em eventos Anthropic", async () => {
    const sse = bufferedToSse({ text: "Olá mundo", model: "x" }).pipeThrough(
      openAISseToAnthropic("nexus"),
    );
    const text = await new Response(sse).text();
    expect(text).toContain("event: message_start");
    expect(text).toContain('"text":"Olá mundo"');
    expect(text.trim().endsWith('data: {"type":"message_stop"}')).toBe(true);
  });
});

describe("skills", () => {
  const rows = [
    skill({ slug: "copy", name: "Copywriting", triggers: ["legenda", "instagram"] }),
    skill({ slug: "dados", name: "Dados", triggers: ["planilha"] }),
    skill({ slug: "off", name: "Off", triggers: ["legenda"], enabled: false }),
    skill({ slug: "design", name: "Designer", triggers: ["legenda"], applies_to: ["designer"] }),
  ];
  it("ativa só skills ligadas, do escopo certo, pelos gatilhos (com acento ou não)", () => {
    expect(
      pickSkills(rows, "Crie 3 LEGENDAS? não… uma legenda pro Instagram", { scope: "chat" }).map(
        (s) => s.slug,
      ),
    ).toEqual(["copy"]);
    expect(pickSkills(rows, "oi tudo bem", { scope: "chat" })).toEqual([]);
    expect(pickSkills(rows, "oi", { scope: "chat", forced: ["dados"] }).map((s) => s.slug)).toEqual(
      ["dados"],
    );
  });
  it("não confunde pedaço de palavra com gatilho", () => {
    expect(scoreSkill(skill({ triggers: ["app"] }), "aplicativo happy")).toBe(0);
    expect(scoreSkill(skill({ triggers: ["app"] }), "meu app novo")).toBe(2);
  });
  it("limita o tamanho das instruções", () => {
    const long = "linha\n".repeat(5000);
    expect(clip(long, 1000).length).toBeLessThan(1100);
    expect(
      buildSkillSystemPrompt([skill({ name: "X", instructions: long })], { budget: 2000 }).length,
    ).toBeLessThan(3000);
  });
});

describe("skills do Designer", () => {
  const spec: DesignSpec = {
    kind: "flyer",
    niche: "barbearia",
    brand: "Dom Navalha",
    items: ["Corte R$ 45,00"],
    palette: ["#0E0E0E", "#C9A227"],
    contacts: ["(11) 99999-0000"],
    copy: ["Estilo que fala por você"],
    format: "square",
    pages: 1,
    language: "pt-BR",
  };
  it("escolhe o playbook do nicho", () => {
    expect(playbookFor("Barbearia do Zé").id).toBe("barbearia");
    expect(playbookFor("pizzaria").id).toBe("restaurante");
    expect(playbookFor("xyz").id).toBe("generico");
  });
  it("prompt curto, em inglês, sem texto e com cores por nome", () => {
    const p = buildImagePrompt(spec, 1);
    expect(p.length).toBeLessThan(700);
    expect(p).toContain(NO_TEXT_RULE);
    expect(p).toMatch(/deep black|gold/);
    expect(p).not.toMatch(/R\$|Dom Navalha|99999/);
  });
  it("nomeia cores", () => {
    expect(colorName("#000000")).toBe("deep black");
    expect(colorName("#FFFFFF")).toBe("white");
    expect(colorName("#1F7A8C")).toContain("teal");
  });
  it("detecta texto obrigatório faltando no SVG", () => {
    const svg =
      "<svg><text>DOM NAVALHA</text><text>Corte R$ 45,00</text><text>Estilo que fala por você</text></svg>";
    expect(missingFromSvg(spec, svg)).toEqual(["(11) 99999-0000"]);
  });
});

describe("clonagem gratuita (Spaces)", () => {
  it("mapeia os parâmetros pelo nome", () => {
    const args = buildArgs(
      [
        { parameter_name: "text_input", component: "Textbox" },
        { parameter_name: "language_id", component: "Dropdown" },
        { parameter_name: "audio_prompt_path_input", component: "Audio" },
        {
          parameter_name: "exaggeration_input",
          component: "Slider",
          parameter_has_default: true,
          parameter_default: 0.5,
        },
      ],
      { text: "Olá", audio: { path: "x.wav" }, language: "pt" },
    );
    expect(args).toEqual(["Olá", "pt", { path: "x.wav" }, 0.5]);
    const f5 = buildArgs(
      [
        { parameter_name: "ref_audio_input", component: "Audio" },
        { parameter_name: "ref_text_input", component: "Textbox" },
        { parameter_name: "gen_text_input", component: "Textbox" },
      ],
      { text: "Olá", audio: "A", language: "pt" },
    );
    expect(f5).toEqual(["A", "", "Olá"]);
  });
});
