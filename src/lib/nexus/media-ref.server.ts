// Estudos de estilo (imagem, vídeo, 3D): guardados em mq_jobs (kind "media_ref"), sem tabela nova.
import { jaccard } from "./build.server";
import { COPY_LIMIT, hamming, MEDIA_STUDY_SYSTEM } from "./media-ref";

export type MediaTarget = "image" | "video" | "3d";
export type MediaRef = { id: string; name: string; target: MediaTarget; study: string; style: string; negative: string; hashes: string[]; active: boolean; always: boolean };

export async function mediaRefs(admin: any, target?: MediaTarget): Promise<MediaRef[]> {
  const { data } = await admin.from("mq_jobs").select("id, prompt, meta").eq("kind", "media_ref").order("created_at", { ascending: false }).limit(200);
  return ((data ?? []) as any[])
    .map((j) => ({
      id: j.id,
      name: j.prompt,
      target: j.meta?.target,
      study: String(j.meta?.study ?? ""),
      style: String(j.meta?.style_prompt ?? ""),
      negative: String(j.meta?.negative ?? ""),
      hashes: Array.isArray(j.meta?.hashes) ? j.meta.hashes : [],
      active: j.meta?.active !== false,
      always: j.meta?.always === true,
    }))
    .filter((r) => !target || r.target === target);
}

/** Estilo para um pedido: o escolhido pelo id, senão o que combina com o texto, senão um marcado "sempre". */
export async function styleForPrompt(admin: any, target: MediaTarget, prompt: string, explicit?: string | null) {
  const refs = (await mediaRefs(admin, target)).filter((r) => r.active && r.style);
  if (!refs.length) return null;
  if (explicit) return refs.find((r) => r.id === explicit) ?? null;
  const best = refs.map((r) => ({ r, s: jaccard(prompt, `${r.name} ${r.study.slice(0, 1200)}`) })).sort((a, b) => b.s - a.s)[0];
  if (best && best.s >= 0.06) return best.r;
  return refs.find((r) => r.always) ?? null;
}

/** IA que enxerga (Gemini do Puter, ou a especialidade "visão" da Nexus) escreve o estudo. */
export async function writeMediaStudy(admin: any, target: MediaTarget, name: string, images: { bytes: Uint8Array; mime: string }[]) {
  const sys = MEDIA_STUDY_SYSTEM(target);
  const user = `Reference set: ${name}`;
  let text = "";
  let model = "";
  const T = await import("./puter-team.server");
  const vis = await T.puterTargets(admin, "vision");
  if (vis.length) {
    try {
      const { puterVision } = await import("./puter-media.server");
      text = await puterVision(`${sys}\n\n${user}`, images, vis[0]!.model_id, 1500);
      model = `puter · ${vis[0]!.model_id}`;
    } catch {
      text = "";
    }
  }
  if (!text) {
    const b64 = (u: Uint8Array) => {
      let s = "";
      for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
      return btoa(s);
    };
    const { runGateway } = await import("./gateway");
    const r = await runGateway(
      admin,
      {
        messages: [
          { role: "system", content: sys },
          { role: "user", content: [{ type: "text", text: user }, ...images.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mime};base64,${b64(i.bytes)}` } }))] as any },
        ],
        temperature: 0.2,
        max_tokens: 1500,
      },
      { specialty: "vision" as any },
    );
    if (!r.ok) throw new Error(r.error ?? "Nenhuma IA que enxerga imagem respondeu");
    text = r.text;
    model = `${r.provider_slug} · ${r.model}`;
  }
  const m = /\{[\s\S]*\}/.exec(text);
  let j: any = null;
  try {
    j = m ? JSON.parse(m[0]) : null;
  } catch {
    j = null;
  }
  return {
    study: String(j?.study ?? text).slice(0, 6000),
    style: String(j?.style_prompt ?? "").slice(0, 500),
    negative: String(j?.negative ?? "").slice(0, 300),
    model,
  };
}

/** Distância da imagem gerada para a referência mais parecida. */
export async function closestRef(admin: any, target: MediaTarget, hash: string) {
  let best: { name: string; distance: number } | null = null;
  for (const r of await mediaRefs(admin, target))
    for (const h of r.hashes) {
      const d = hamming(hash, h);
      if (!best || d < best.distance) best = { name: r.name, distance: d };
    }
  return best ? { ...best, tooClose: best.distance <= COPY_LIMIT } : null;
}
