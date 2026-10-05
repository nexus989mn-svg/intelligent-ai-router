const MODEL = "openai/gpt-6-astra";

async function readText(response: Response) {
  if (!response.body) throw new Error("A Nexus não retornou o teste");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  let text = "";
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    pending += chunk.value;
    const blocks = pending.split(/\r?\n\r?\n/);
    pending = blocks.pop() ?? "";
    for (const block of blocks) for (const line of block.split(/\r?\n/)) {
      if (!line.startsWith("data:")) continue;
      try {
        const event = JSON.parse(line.slice(5).trim()) as any;
        if (event.type === "response.output_text.delta") text += String(event.delta ?? "");
      } catch { /* incomplete event */ }
    }
  }
  return text;
}

export async function createDesignTestBrief(niche: string, kind: string) {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) throw new Error("LOVABLE_API_KEY ausente");
  const schema = {
    type: "object", additionalProperties: false,
    properties: {
      brand: { type: "string" }, niche: { type: "string" }, brief: { type: "string" },
      items: { type: "array", items: { type: "string" } }, copy: { type: "array", items: { type: "string" } },
      contacts: { type: "array", items: { type: "string" } }, palette: { type: "array", items: { type: "string" } },
    },
    required: ["brand", "niche", "brief", "items", "copy", "contacts", "palette"],
  };
  const response = await fetch("https://ai.gateway.lovable.dev/v1/responses", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Lovable-API-Key": key, "X-Lovable-AIG-SDK": "fetch" },
    body: JSON.stringify({
      model: MODEL, stream: true, store: false,
      reasoning: { effort: "low", summary: "auto" }, include: ["reasoning.encrypted_content"],
      instructions: "Crie um briefing fictício completo, específico e realista para testar um designer profissional. Não use placeholders. Para logo, descreva personalidade, símbolo original, aplicações e restrições; a marca pode nascer apenas do nome e nicho.",
      input: [{ role: "user", content: [{ type: "input_text", text: `Gere JSON para um teste de ${kind} no nicho ${niche}. Use 3-5 cores hexadecimais, detalhes culturais adequados e conteúdo em português do Brasil.` }] }],
      text: { format: { type: "json_schema", name: "design_test", strict: true, schema } },
    }),
  });
  if (!response.ok) throw new Error(`A Nexus não conseguiu criar o teste: HTTP ${response.status}`);
  const text = await readText(response);
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Teste retornado em formato inválido");
  return JSON.parse(text.slice(start, end + 1));
}