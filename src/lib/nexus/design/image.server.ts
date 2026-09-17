// Nexus Design — geração de arte de alta fidelidade (tipografia e layout).
// Usa o modelo de imagem do Lovable AI; se falhar, o runner volta para a
// fila de mídia gratuita (Pollinations e afins).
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

export async function generateDesignImage(
  admin: any,
  opts: { prompt: string; width: number; height: number },
): Promise<DesignImageResult> {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) return { url: null, error: "LOVABLE_API_KEY ausente" };

  const model = "openai/gpt-image-2.5-sunburst";
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 180_000);
  try {
    const res = await fetch("https://ai.gateway.lovable.dev/v1/images/generations", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        prompt: exactRequirements(opts),
        size: sizeFor(opts.width, opts.height),
        n: 1,
      }),
      signal: ctl.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return { url: null, error: `HTTP ${res.status} ${text.slice(0, 200)}` };
    }
    const json = (await res.json()) as any;
    const b64: string | undefined = json?.data?.[0]?.b64_json;
    const remote: string | undefined = json?.data?.[0]?.url;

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
  } finally {
    clearTimeout(timer);
  }
}
