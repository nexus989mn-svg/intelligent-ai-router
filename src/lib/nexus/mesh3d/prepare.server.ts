// Agentes gratuitos do Gerador 3D (estilo Meshy):
// 1) Analista (Gemini grátis dos Provedores) identifica o objeto principal da foto;
// 2) Limpador (FLUX Kontext, Space grátis do Hugging Face) refaz a foto só com o objeto inteiro em fundo branco;
// 3) Conferente (Gemini) confirma que a foto limpa é o MESMO objeto; senão o motor 3D recebe a foto original.
// 4) Revisor (Gemini) compara vistas renderizadas do modelo 3D com a foto original.
import { GradioSession, pickFiles } from "./gradio.server";

export const KONTEXT_SPACE = "https://black-forest-labs-flux-1-kontext-dev.hf.space";

function toB64(bytes: Uint8Array) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function geminiKey(admin: any): Promise<{ key: string; model: string } | null> {
  const { data: row } = await admin
    .from("providers")
    .select("enabled,status,default_model,secret_name")
    .eq("slug", "gemini")
    .maybeSingle();
  if (!row || row.status === "no_credit") return null;
  const s = String(row.secret_name ?? "").trim();
  const key = /^AIza/.test(s) ? s : process.env[s] || process.env.GEMINI_API_KEY;
  if (!key) return null;
  return { key, model: String(row.default_model || "gemini-2.5-flash").replace(/-image.*$/, "") };
}

export async function geminiJson(
  admin: any,
  prompt: string,
  images: { bytes: Uint8Array; mime: string }[],
  maxTokens = 600,
): Promise<any> {
  const g = await geminiKey(admin);
  if (!g) {
    // sem chave do Google: usa o Gemini do Puter (conta conectada na aba "Time do Puter")
    const T = await import("../puter-team.server");
    const targets = await T.puterTargets(admin, "vision");
    if (!targets.length) throw new Error("gemini_unavailable");
    const { puterVision } = await import("../puter-media.server");
    const text = await puterVision(`${prompt}\n\nResponda só com JSON.`, images, targets[0]!.model_id, maxTokens + 400);
    return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  }
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${g.model}:generateContent?key=${g.key}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: prompt },
              ...images.map((i) => ({ inline_data: { mime_type: i.mime, data: toB64(i.bytes) } })),
            ],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          maxOutputTokens: maxTokens,
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
      signal: AbortSignal.timeout(60_000),
    },
  );
  if (!r.ok) throw new Error(`gemini_${r.status}`);
  const text = ((await r.json()).candidates?.[0]?.content?.parts ?? [])
    .map((p: any) => p.text ?? "")
    .join("");
  return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
}

export type Analysis = {
  label: string;
  description: string;
  needs_cleanup: boolean;
  reason: string;
};

export async function analyzePhoto(
  admin: any,
  img: { bytes: Uint8Array; mime: string },
): Promise<Analysis> {
  const a = await geminiJson(
    admin,
    `You prepare photos for an image-to-3D engine (like Meshy). Identify the ONE main physical object the user wants as a 3D model. Ignore scenery, smoke, magic effects, floors, walls, other objects and hands holding it.
Reply JSON {"label": short english name, "description": english, precise: shape, proportions, materials, exact colors, symbols/marks, parts (max 60 words), "needs_cleanup": true if the photo has anything besides the object on a plain background (scene, effects, hands, clutter, strong shadows) or the object is cropped/partly hidden, "reason": short}.`,
    [img],
  );
  return {
    label: String(a.label ?? "object").slice(0, 80),
    description: String(a.description ?? "").slice(0, 600),
    needs_cleanup: a.needs_cleanup !== false,
    reason: String(a.reason ?? "").slice(0, 200),
  };
}

export async function cleanPhoto(
  img: { bytes: Uint8Array; mime: string },
  a: Analysis,
  tokens: { label: string; tok: string | null }[],
) {
  const prompt = `Studio product photo of this exact ${a.label} (${a.description}), as a solid physical 3D object seen from a slight three-quarter angle so its thickness and sides are visible. The whole object fully visible and centered on a plain pure white background, soft even lighting, no shadows. Keep the exact same shape, proportions, colors, symbols and surface texture. Remove all smoke, effects, people, hands and scenery. Do not add anything.`;
  const errors: string[] = [];
  for (const t of tokens) {
    try {
      const g = new GradioSession(KONTEXT_SPACE, t.tok);
      await g.init();
      const up = {
        ...(await g.upload(img.bytes, img.mime, "in.jpg")),
        meta: { _type: "gradio.FileData" },
      };
      const out = await g.run("infer", [up, prompt, 0, true, 2.5, 28], 150_000);
      const f = pickFiles(out)[0];
      if (!f) throw new Error("no_image");
      const r = await fetch(g.fileUrl(f.path), {
        headers: t.tok ? { Authorization: `Bearer ${t.tok}` } : {},
      });
      if (!r.ok) throw new Error(`download_${r.status}`);
      return {
        bytes: new Uint8Array(await r.arrayBuffer()),
        mime: r.headers.get("content-type")?.split(";")[0] || "image/webp",
        key: t.label,
      };
    } catch (e: any) {
      errors.push(`${t.label}: ${String(e?.message ?? e).slice(0, 160)}`);
    }
  }
  throw new Error(`kontext: ${errors.join(" | ")}`);
}

export async function verifyClean(
  admin: any,
  original: { bytes: Uint8Array; mime: string },
  clean: { bytes: Uint8Array; mime: string },
  a: Analysis,
) {
  const v = await geminiJson(
    admin,
    `Image 1 is the user's photo. Image 2 was regenerated to isolate the main object (${a.label}) for 3D modeling.
Check image 2: same object as image 1 (same shape, proportions, colors, symbols), complete and alone on a plain background, nothing invented or missing.
Reply JSON {"same_object": bool, "complete": bool, "score": 0-10, "issues": [short strings]}.`,
    [original, clean],
  );
  const score = Number(v.score) || 0;
  return {
    ok: v.same_object === true && v.complete !== false && score >= 7,
    score,
    issues: Array.isArray(v.issues) ? v.issues.map(String).slice(0, 5) : [],
  };
}

export async function reviewModel(
  admin: any,
  photo: { bytes: Uint8Array; mime: string },
  views: { bytes: Uint8Array; mime: string },
  label: string,
) {
  const v = await geminiJson(
    admin,
    `Image 1 is the user's photo of "${label}". Image 2 shows 4 rendered views (front, right, back, left) of a 3D model generated from it.
Judge like a 3D artist: does the model reproduce the object faithfully (shape, proportions, colors, texture, symbols) with no deformation, holes, melted parts, extra blobs or invented pieces?
Reply JSON {"score": 0-10, "faithful": bool, "issues": [short strings in Brazilian Portuguese]}.`,
    [photo, views],
  );
  const score = Number(v.score) || 0;
  return {
    score,
    faithful: v.faithful === true && score >= 6,
    issues: Array.isArray(v.issues) ? v.issues.map(String).slice(0, 5) : [],
  };
}
