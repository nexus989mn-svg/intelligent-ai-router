// Motores 3D opcionais com créditos gratuitos mensais (Meshy, Tripo).
// DESLIGADOS por padrão. Para ativar, configure no Lovable (Secrets):
//   MESH3D_EXTRA_ENGINE = "meshy" ou "tripo"
//   MESHY_API_KEY  (para Meshy)  ou  TRIPO_API_KEY (para Tripo)
// Só entram depois que os motores gratuitos do Hugging Face falharem.
// Observação: integração preparada, ainda não validada com chave real.

export type ExtraEngine = "meshy" | "tripo";

export function extraEngineConfig() {
  const want = (process.env.MESH3D_EXTRA_ENGINE || "").toLowerCase();
  const keys = {
    meshy: Boolean(process.env.MESHY_API_KEY),
    tripo: Boolean(process.env.TRIPO_API_KEY),
  };
  const active: ExtraEngine | null =
    want === "meshy" && keys.meshy ? "meshy" : want === "tripo" && keys.tripo ? "tripo" : null;
  return { active, requested: want || null, keys };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchGlb(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`download_${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

async function meshy(imageUrl: string, budgetMs: number) {
  const key = process.env.MESHY_API_KEY!;
  const base = "https://api.meshy.ai/openapi/v1/image-to-3d";
  const create = await fetch(base, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ image_url: imageUrl, should_texture: true, enable_pbr: false }),
  });
  if (!create.ok)
    throw new Error(`meshy_create_${create.status}: ${(await create.text()).slice(0, 160)}`);
  const { result: id } = (await create.json()) as { result: string };
  const end = Date.now() + budgetMs;
  while (Date.now() < end) {
    await sleep(5000);
    const st = await fetch(`${base}/${id}`, { headers: { Authorization: `Bearer ${key}` } });
    if (!st.ok) continue;
    const j: any = await st.json();
    if (j.status === "SUCCEEDED" && j.model_urls?.glb)
      return { bytes: await fetchGlb(j.model_urls.glb) };
    if (j.status === "FAILED" || j.status === "CANCELED")
      throw new Error(`meshy_${j.status}: ${j.task_error?.message ?? ""}`);
  }
  throw new Error("meshy_timeout");
}

async function tripo(imageUrl: string, budgetMs: number) {
  const key = process.env.TRIPO_API_KEY!;
  const base = "https://api.tripo3d.ai/v2/openapi/task";
  const type = /\.png(\?|$)/i.test(imageUrl)
    ? "png"
    : /\.webp(\?|$)/i.test(imageUrl)
      ? "webp"
      : "jpg";
  const create = await fetch(base, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "image_to_model", file: { type, url: imageUrl } }),
  });
  if (!create.ok)
    throw new Error(`tripo_create_${create.status}: ${(await create.text()).slice(0, 160)}`);
  const id = ((await create.json()) as any)?.data?.task_id;
  if (!id) throw new Error("tripo_no_task");
  const end = Date.now() + budgetMs;
  while (Date.now() < end) {
    await sleep(5000);
    const st = await fetch(`${base}/${id}`, { headers: { Authorization: `Bearer ${key}` } });
    if (!st.ok) continue;
    const d: any = ((await st.json()) as any)?.data;
    const url =
      d?.output?.pbr_model ??
      d?.output?.model ??
      d?.result?.pbr_model?.url ??
      d?.result?.model?.url;
    if (d?.status === "success" && url) return { bytes: await fetchGlb(url) };
    if (["failed", "cancelled", "banned", "expired"].includes(d?.status))
      throw new Error(`tripo_${d.status}`);
  }
  throw new Error("tripo_timeout");
}

export async function runExtraEngine(engine: ExtraEngine, imageUrl: string, budgetMs: number) {
  if (!imageUrl) throw new Error("imagem sem URL pública");
  return engine === "meshy" ? meshy(imageUrl, budgetMs) : tripo(imageUrl, budgetMs);
}
