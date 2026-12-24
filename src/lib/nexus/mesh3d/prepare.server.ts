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
  // V61.2 (cópia fiel): o que é, o estilo e o que não pode faltar no 3D
  kind: "character" | "creature" | "object";
  style: string;
  must_have: string[];
};

export async function analyzePhoto(
  admin: any,
  img: { bytes: Uint8Array; mime: string },
): Promise<Analysis> {
  const a = await geminiJson(
    admin,
    `You prepare photos for an image-to-3D engine (like Meshy). Identify the ONE main physical object the user wants as a 3D model. Ignore scenery, smoke, magic effects, floors, walls, other objects and hands holding it.
Reply JSON {"label": short english name, "description": english, precise: shape, proportions, materials, exact colors, symbols/marks, parts (max 60 words), "needs_cleanup": true if the photo has anything besides the object on a plain background (scene, effects, hands, clutter, strong shadows) or the object is cropped/partly hidden, "reason": short,
"kind": "character" for any person or humanoid character (real or drawn), "creature" for monsters/animals/non-humanoid beings, "object" for everything else,
"style": the visual style exactly as in the photo (e.g. "anime cel-shaded", "realistic photo", "cartoon", "low poly", "painted"),
"must_have": up to 8 short english items that MUST appear in the 3D model so it is identical to the photo (distinctive parts, marks, colors, accessories, hairstyle, weapon)}.`,
    [img],
  );
  return {
    label: String(a.label ?? "object").slice(0, 80),
    description: String(a.description ?? "").slice(0, 600),
    needs_cleanup: a.needs_cleanup !== false,
    reason: String(a.reason ?? "").slice(0, 200),
    kind: a.kind === "character" || a.kind === "creature" ? a.kind : "object",
    style: String(a.style ?? "").slice(0, 60),
    must_have: Array.isArray(a.must_have) ? a.must_have.map((x: any) => String(x).slice(0, 60)).slice(0, 8) : [],
  };
}

/** V61.2: pedido para a IA de imagem conforme o que é a foto (personagem vira corpo inteiro em pose T). */
export function cleanPrompt(a: Analysis, opts: { neutral?: boolean } = {}): string {
  const keep = a.must_have.length ? ` It must keep: ${a.must_have.join(", ")}.` : "";
  const style = a.style ? ` Keep the same ${a.style} style.` : " Keep the same art style.";
  // pedido neutro (quando o filtro da IA recusa): sem nomes nem descrição
  if (opts.neutral && a.kind === "character")
    return `Full-body view of the exact same character from this image, front view, standing in a T-pose (arms straight out to the sides), the whole body from head to feet visible, centered on a plain pure white background, soft even lighting. Same face, hair, outfit, colors, markings and art style. Remove the background, glow and effects. Do not add anything.`;
  if (opts.neutral)
    return `Keep exactly the same subject, same pose, same colors, same details and same art style as in this image. Only remove the background, glow, light effects and smoke, and place it centered on a plain pure white background with soft even lighting. Do not change or add anything.`;
  return (
    a.kind === "character"
      ? `Full-body character sheet of this exact same ${a.label}, front view, standing in a T-pose (arms straight out to the sides, palms down, legs slightly apart), the whole body from head to feet fully visible and centered on a plain pure white background, soft even lighting. Same face, same hairstyle, same outfit, same colors, same markings and accessories (${a.description}).${keep}${style} Remove all effects, aura, smoke and scenery. Do not add anything.`
      : a.kind === "creature"
        ? `Full-body view of this exact same ${a.label}, standing in a neutral pose, seen from a slight three-quarter front angle, the whole creature fully visible and centered on a plain pure white background, soft even lighting. Same shape, proportions, colors, markings and parts (${a.description}).${keep}${style} Remove all effects and scenery. Do not add anything.`
        : `Studio product photo of this exact ${a.label} (${a.description}), as a solid physical 3D object seen from a slight three-quarter angle so its thickness and sides are visible. The whole object fully visible and centered on a plain pure white background, soft even lighting, no shadows. Keep the exact same shape, proportions, colors, symbols and surface texture.${keep} Remove all smoke, effects, people, hands and scenery. Do not add anything.`);
}

export async function cleanPhoto(
  img: { bytes: Uint8Array; mime: string },
  a: Analysis,
  tokens: { label: string; tok: string | null }[],
  opts: { admin?: any } = {},
) {
  const errors: string[] = [];
  // 1º pedido completo; se o filtro da IA recusar, 2º pedido neutro; se recusar de novo, imagem do Gemini (se a chave permitir)
  for (const neutral of [false, true]) {
    const prompt = cleanPrompt(a, { neutral });
    try {
      return await kontextRun(img, prompt, tokens, errors);
    } catch (e: any) {
      if (!/content filter/i.test(String(e?.message ?? e))) break;
    }
  }
  if (opts.admin) {
    try {
      return await geminiEdit(opts.admin, img, cleanPrompt(a, { neutral: true }));
    } catch (e: any) {
      errors.push(`gemini-imagem: ${String(e?.message ?? e).slice(0, 120)}`);
    }
  }
  throw new Error(`kontext: ${errors.join(" | ")}`);
}

/** Edição de imagem pelo Gemini (modelo de imagem), usada só quando o Kontext recusa. */
async function geminiEdit(admin: any, img: { bytes: Uint8Array; mime: string }, prompt: string) {
  const g = await geminiKey(admin);
  if (!g) throw new Error("sem chave Gemini");
  let bin = "";
  for (let i = 0; i < img.bytes.length; i += 0x8000) bin += String.fromCharCode(...img.bytes.subarray(i, i + 0x8000));
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${g.key}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }, { inline_data: { mime_type: img.mime, data: btoa(bin) } }] }], generationConfig: { responseModalities: ["IMAGE"] } }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const part = ((await r.json()).candidates?.[0]?.content?.parts ?? []).find((p: any) => p.inline_data?.data || p.inlineData?.data);
  const d = part?.inline_data ?? part?.inlineData;
  if (!d?.data) throw new Error("sem imagem");
  return { bytes: Uint8Array.from(atob(d.data), (c) => c.charCodeAt(0)), mime: d.mime_type ?? d.mimeType ?? "image/png", key: "gemini-imagem" };
}

async function kontextRun(img: { bytes: Uint8Array; mime: string }, prompt: string, tokens: { label: string; tok: string | null }[], errors: string[]) {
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
      const m = String(e?.message ?? e);
      errors.push(`${t.label}: ${m.slice(0, 160)}`);
      // recusa do filtro vale para todas as chaves: não adianta esperar nas outras
      if (/content filter/i.test(m)) throw new Error(`content filter: ${m.slice(0, 120)}`);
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
Check image 2: same ${a.kind === "object" ? "object" : "character/creature"} as image 1 (same shape, proportions, colors, symbols${a.kind === "character" ? ", same face, hair and outfit, full body in T-pose" : ""}), same visual style, complete and alone on a plain background, nothing invented or missing.${a.must_have.length ? ` Every one of these must be visible: ${a.must_have.join(", ")}.` : ""}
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
  must: string[] = [],
) {
  const v = await geminiJson(
    admin,
    `Image 1 is the user's photo of "${label}". Image 2 shows 4 rendered views (front, right, back, left) of a 3D model generated from it.
Judge like a 3D artist: does the model reproduce the object faithfully (shape, proportions, colors, texture, symbols) with no deformation, holes, melted parts, extra blobs or invented pieces?${must.length ? ` It must be IDENTICAL to the photo: check each of these is present and correct: ${must.join(", ")}; any missing one is an issue and makes it not faithful.` : ""}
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
