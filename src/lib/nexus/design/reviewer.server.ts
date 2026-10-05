import type { DesignSpec } from "./brief";
import type { ArtDirection } from "./director.server";

const MODEL = "openai/gpt-6-astra";

async function readText(response: Response) {
  if (!response.body) throw new Error("Revisão visual sem resposta");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  let text = "";
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    pending += chunk.value;
    const blocks = pending.split(/\r?\n\r?\n/);
    pending = blocks.pop() ?? "";
    for (const block of blocks) {
      for (const line of block.split(/\r?\n/)) {
        if (!line.startsWith("data:")) continue;
        try {
          const event = JSON.parse(line.slice(5).trim()) as any;
          if (event.type === "response.output_text.delta") text += String(event.delta ?? "");
          if (event.type === "error" || event.type === "response.failed") throw new Error(event.error?.message ?? event.response?.error?.message ?? "Revisão visual falhou");
        } catch (error) {
          if (error instanceof SyntaxError) continue;
          throw error;
        }
      }
    }
  }
  return text;
}

export async function reviewGeneratedVisual(opts: { imageUrl: string; spec: DesignSpec; direction: ArtDirection }) {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) throw new Error("LOVABLE_API_KEY ausente para revisão visual");
  const schema = {
    type: "object", additionalProperties: false,
    properties: { approved: { type: "boolean" }, score: { type: "number" }, problems: { type: "array", items: { type: "string" } }, correction: { type: "string" } },
    required: ["approved", "score", "problems", "correction"],
  };
  const response = await fetch("https://ai.gateway.lovable.dev/v1/responses", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Lovable-API-Key": key, "X-Lovable-AIG-SDK": "fetch" },
    body: JSON.stringify({
      model: MODEL,
      stream: true,
      store: false,
      reasoning: { effort: "low", summary: "auto" },
      include: ["reasoning.encrypted_content"],
      instructions: "Atue como diretor de arte revisor. Reprove imagens genéricas, incoerentes com o nicho, com texto/marca d'água, aparência de banco de imagens, baixa qualidade, composição sem espaço para diagramação ou sem os detalhes visuais pedidos.",
      input: [{ role: "user", content: [
        { type: "input_text", text: `Avalie a imagem-base para ${opts.spec.kind}/${opts.spec.niche}. Conceito: ${opts.direction.concept}. Composição: ${opts.direction.layout}. Detalhes obrigatórios: ${(opts.direction.visualDetails ?? []).join("; ")}. Aprove somente com score >= 8.5.` },
        { type: "input_image", image_url: opts.imageUrl },
      ] }],
      text: { format: { type: "json_schema", name: "visual_review", strict: true, schema } },
    }),
  });
  if (!response.ok) throw new Error(`Revisão visual falhou: HTTP ${response.status} ${(await response.text()).slice(0, 220)}`);
  const raw = await readText(response);
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Revisão visual retornou JSON inválido");
  const parsed = JSON.parse(raw.slice(start, end + 1)) as { approved: boolean; score: number; problems: string[]; correction: string };
  return { ...parsed, approved: parsed.approved === true && Number(parsed.score) >= 8.5 };
}