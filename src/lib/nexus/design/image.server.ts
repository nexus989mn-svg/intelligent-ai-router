// Nexus Design — geração de arte de alta fidelidade (tipografia e layout).
// Usa exclusivamente o modelo profissional do Lovable AI. Não há fallback
// para geradores gratuitos, evitando marcas d'água e entregas genéricas.
const BUCKET = "nexus-media";
const SIGNED_TTL = 60 * 60 * 24 * 365;

export interface DesignImageResult {
  url: string | null;
  mime?: string;
  model?: string;
  provider?: string;
  error?: string;
}

function exactRequirements(opts: { prompt: string; width: number; height: number }) {
  return [
    opts.prompt,
    `Final canvas ${opts.width} by ${opts.height} pixels`,
    "Create the final original artwork directly; do not imitate a screenshot, editor, mockup, template marketplace, social network post, or another AI tool",
    "No watermark, no signature, no stock-photo logo, no generator logo, no UI chrome, no browser frame, no Canva or Pinterest marks",
    "Use every requested brand name, item, price, contact and headline exactly as supplied; do not invent, translate, omit, replace or misspell any content",
    "If a requested detail is absent, leave that area clean instead of inventing filler content",
    "Professional human art direction, deliberate hierarchy, production-ready composition, original visual system",
  ].join(". ");
}

function sizeFor(width: number, height: number) {
  const r = width / height;
  if (r > 1.2) return "1536x1024";
  if (r < 0.85) return "1024x1536";
  return "1024x1024";
}

type GatewayImagePayload = {
  type?: string;
  b64_json?: string;
  error?: { message?: string };
  data?: { b64_json?: string; url?: string }[];
};

async function readStreamingImage(res: Response) {
  if (!res.body) throw new Error("A geração profissional retornou uma resposta vazia");
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  let sawEvent = false;
  let completed = false;
  let b64: string | undefined;

  const consume = (block: string) => {
    let eventName = "";
    const dataLines: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("event:")) eventName = line.slice(6).trim();
      if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
    }
    if (!dataLines.length) return;
    const raw = dataLines.join("\n");
    if (raw === "[DONE]") return;
    let payload: GatewayImagePayload;
    try {
      payload = JSON.parse(raw) as GatewayImagePayload;
    } catch {
      return;
    }
    sawEvent = true;
    if (eventName === "error" || payload.type === "error") {
      throw new Error(payload.error?.message || "A geração profissional foi recusada");
    }
    if (eventName === "image_generation.partial_image" && payload.b64_json) b64 = payload.b64_json;
    if (eventName === "image_generation.completed") {
      completed = true;
      if (payload.b64_json) b64 = payload.b64_json;
    }
  };

  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    pending += chunk.value;
    const blocks = pending.split(/\r?\n\r?\n/);
    pending = blocks.pop() ?? "";
    for (const block of blocks) consume(block);
  }
  if (pending.trim()) consume(pending);
  if (!sawEvent) return { zeroEvents: true as const };
  if (!completed) throw new Error("A geração profissional terminou sem confirmar a imagem final");
  if (!b64) throw new Error("A geração profissional confirmou a entrega sem dados de imagem");
  return { zeroEvents: false as const, b64 };
}

async function gatewayRequest(key: string, opts: { prompt: string; width: number; height: number }, stream: boolean) {
  const body: Record<string, unknown> = {
    model: "openai/gpt-image-2.5-sunburst",
    prompt: exactRequirements(opts),
    size: sizeFor(opts.width, opts.height),
    quality: "high",
    output_format: "png",
    stream,
  };
  if (stream) body.partial_images = 1;
  return fetch("https://ai.gateway.lovable.dev/v1/images/generations", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function generateDesignImage(
  admin: any,
  opts: { prompt: string; width: number; height: number },
): Promise<DesignImageResult> {
  // Modelo pago desativado: o Designer não usa gerador de imagem pago.
  const key = "";
  if (!key) return { url: null, error: "modelo pago desativado" };

  const model = "openai/gpt-image-2.5-sunburst";
  try {
    const res = await gatewayRequest(key, opts, true);
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return { url: null, error: `HTTP ${res.status} ${text.slice(0, 200)}` };
    }
    const streamed = await readStreamingImage(res);
    let b64: string | undefined;
    let remote: string | undefined;
    if (streamed.zeroEvents) {
      const replay = await gatewayRequest(key, opts, false);
      if (!replay.ok) {
        const text = await replay.text().catch(() => "");
        return { url: null, error: `HTTP ${replay.status} ${text.slice(0, 200)}` };
      }
      const json = (await replay.json()) as GatewayImagePayload;
      b64 = json.data?.[0]?.b64_json;
      remote = json.data?.[0]?.url;
    } else {
      b64 = streamed.b64;
    }

    let bytes: Uint8Array | null = null;
    let mime = "image/png";
    if (b64) {
      const bin = atob(b64);
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    } else if (remote) {
      const img = await fetch(remote);
      if (!img.ok) return { url: null, error: `download ${img.status}` };
      bytes = new Uint8Array(await img.arrayBuffer());
      mime = img.headers.get("content-type") || mime;
    }
    if (!bytes) return { url: null, error: "resposta sem imagem" };

    const day = new Date().toISOString().slice(0, 10);
    const path = `design/${day}/${crypto.randomUUID()}.${mime.includes("jpeg") ? "jpg" : "png"}`;
    const up = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: mime, upsert: true });
    if (up.error) return { url: null, error: up.error.message };
    const signed = await admin.storage.from(BUCKET).createSignedUrl(path, SIGNED_TTL);
    return {
      url: signed.data?.signedUrl ?? null,
      mime,
      model,
      provider: "lovable-ai",
    };
  } catch (e) {
    return { url: null, error: e instanceof Error ? e.message : String(e) };
  }
}
