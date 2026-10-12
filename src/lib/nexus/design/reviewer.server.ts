import type { DesignSpec } from "./brief";
import type { ArtDirection } from "./director.server";

const MODEL = "openai/gpt-6-astra";
type ReviewOptions = { imageUrl: string; spec: DesignSpec; direction: ArtDirection; final?: boolean };

function reviewPrompt(opts: ReviewOptions) {
  return opts.final
    ? `Avalie a ARTE FINAL, não só sua foto, para ${opts.spec.kind}/${opts.spec.niche}. Pedido literal: ${JSON.stringify({ brand: opts.spec.brand, items: opts.spec.items, copy: opts.spec.copy, contacts: opts.spec.contacts, notes: opts.spec.notes })}. Direção: ${opts.direction.concept}; ${opts.direction.layout}. Aplicações das referências: ${opts.direction.recipe.join("; ")}. Texto é obrigatório e permitido. Idioma exigido: ${opts.spec.language ?? "pt-BR"} — reprove títulos/rótulos novos em outro idioma e qualquer texto do cliente traduzido ou alterado. Reprove marca d'água, omissões dos itens desta página, palavras inventadas, texto cortado, contraste baixo, sobreposição, catálogo feito apenas de foto com texto por cima, falta de hierarquia e aparência genérica. Observe ritmo, margens, tipografia, alinhamento e adequação ao nicho. O gerador entrega telas 1024x1024, 1024x1536 ou 1536x1024; a proporção mais próxima do formato pedido é esperada e não deve reduzir a nota. Aprove somente se a peça completa merecer ao menos 8.5/10.`
    : `Avalie a imagem de apoio para ${opts.spec.kind}/${opts.spec.niche}. Conceito: ${opts.direction.concept}. Composição: ${opts.direction.layout}. Detalhes: ${(opts.direction.visualDetails ?? []).join("; ")}. Reprove texto, marca d'água, deformações e foto genérica sem direção de arte. Aprove somente com score >= 8.5.`;
}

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

// Desativado: nenhum modelo pago no Designer.
export async function reviewWithLovable(opts: ReviewOptions) {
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
      instructions: "Atue como diretor de arte revisor rigoroso. Avalie os pixels fornecidos, nunca aprove só porque o prompt declara qualidade. Responda JSON.",
      input: [{ role: "user", content: [
        { type: "input_text", text: reviewPrompt(opts) },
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

type Review = { approved: boolean; score: number; problems: string[]; correction: string; reviewer: string };

async function reviewWithGemini(admin: any, opts: ReviewOptions): Promise<Review> {
  const { data: row } = await admin.from("providers").select("enabled, status, default_model, secret_name").eq("slug", "gemini").maybeSingle();
  const key = row?.enabled && row.status !== "no_credit" ? process.env[row.secret_name] : undefined;
  if (!key) throw new Error("gemini indisponível");
  const image = await fetch(opts.imageUrl);
  if (!image.ok) throw new Error(`imagem HTTP ${image.status}`);
  const bytes = new Uint8Array(await image.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  const model = String(row.default_model || "gemini-2.5-flash").replace(/-image.*$/, "");
  const prompt = `${reviewPrompt(opts)} Responda JSON {"approved":bool,"score":0-10,"problems":[string],"correction":string}.`;
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }, { inline_data: { mime_type: image.headers.get("content-type") || "image/jpeg", data: btoa(binary) } }] }],
      generationConfig: { responseMimeType: "application/json", maxOutputTokens: 4096, thinkingConfig: { thinkingBudget: 512 } },
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`gemini HTTP ${response.status}`);
  const text = ((await response.json()).candidates?.[0]?.content?.parts ?? []).map((part: any) => part.text ?? "").join("");
  const parsed = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  const score = Number(parsed.score) || 0;
  return { approved: parsed.approved === true && score >= 8.5, score, problems: Array.isArray(parsed.problems) ? parsed.problems.map(String) : [], correction: String(parsed.correction ?? ""), reviewer: `gemini:${model}` };
}

/** Visão gratuita do Pollinations (chave da aba Provedores), modelo não pago "openai". */
async function reviewWithPollinations(admin: any, opts: ReviewOptions): Promise<Review> {
  const { getPollinationsKey } = await import("../media/router");
  const key = await getPollinationsKey(admin);
  if (!key) throw new Error("pollinations sem chave");
  const image = await fetch(opts.imageUrl);
  if (!image.ok) throw new Error(`imagem HTTP ${image.status}`);
  const bytes = new Uint8Array(await image.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  const dataUrl = `data:${image.headers.get("content-type") || "image/jpeg"};base64,${btoa(binary)}`;
  const response = await fetch("https://gen.pollinations.ai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: "openai",
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "Você é diretor de arte revisor rigoroso. Avalie somente os pixels da imagem. Responda em json." },
        { role: "user", content: [
          { type: "text", text: `${reviewPrompt(opts)} Leia cada texto visível e compare letra a letra com o pedido. Responda json {"approved":bool,"score":0-10,"problems":[string],"correction":string}.` },
          { type: "image_url", image_url: { url: dataUrl } },
        ] },
      ],
    }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(`pollinations visão HTTP ${response.status}`);
  const text = String((await response.json()).choices?.[0]?.message?.content ?? "");
  const parsed = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  const score = Number(parsed.score) || 0;
  return { approved: parsed.approved === true && score >= 8.5, score, problems: Array.isArray(parsed.problems) ? parsed.problems.map(String) : [], correction: String(parsed.correction ?? ""), reviewer: "pollinations:openai" };
}

/** Revisão visual: Gemini da aba Provedores, depois Lovable AI; sem revisor disponível, não bloqueia. */
export async function reviewGeneratedVisual(admin: any, opts: ReviewOptions): Promise<Review & { skipped?: boolean }> {
  try {
    return await reviewWithGemini(admin, opts);
  } catch (error) {
    console.warn("[designer] revisão Gemini indisponível:", error instanceof Error ? error.message : error);
  }
  try {
    return await reviewWithPollinations(admin, opts);
  } catch (error) {
    console.warn("[designer] revisão Pollinations indisponível:", error instanceof Error ? error.message : error);
  }
  return { approved: !opts.final, score: 0, problems: opts.final ? ["Não foi possível verificar a qualidade da arte final"] : [], correction: "", reviewer: "none", skipped: true };
}

