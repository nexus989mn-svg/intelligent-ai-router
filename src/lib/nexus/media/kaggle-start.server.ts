// Auto-start do Kaggle: quando um pedido é só pro Kaggle e o notebook está fora do ar,
// a Nexus LIGA o notebook sozinha pela API do Kaggle (kernels/push com GPU + internet).
// Credenciais (kaggle.json) ficam em secrets da Nexus. Assim o usuário não clica em nada.
import { KAGGLE_SOURCE_B64 } from "./kaggle-sources";

// Evita disparar vários "ligar" seguidos (o boot leva minutos).
const lastStart: Record<string, number> = {};

function creds(slug: string): { user?: string; key?: string } {
  if (slug === "kaggle") return { user: process.env.KAGGLE_USER, key: process.env.KAGGLE_KEY };
  if (slug === "kaggle-hd")
    return { user: process.env.KAGGLE_HD_USER, key: process.env.KAGGLE_HD_KEY };
  return {};
}

export async function startKaggle(slug: string): Promise<{ ok: boolean; message: string }> {
  const now = Date.now();
  if (lastStart[slug] && now - lastStart[slug] < 180_000)
    return { ok: true, message: "Kaggle já está ligando (aguarde 1-3 min)" };

  const { user, key } = creds(slug);
  if (!user || !key)
    return {
      ok: false,
      message:
        slug === "kaggle"
          ? "faltam os secrets KAGGLE_USER e KAGGLE_KEY na Nexus"
          : "faltam os secrets KAGGLE_HD_USER e KAGGLE_HD_KEY na Nexus",
    };
  const src = KAGGLE_SOURCE_B64[slug];
  if (!src) return { ok: false, message: `sem código-fonte para ${slug}` };

  const text = atob(src); // fonte é ASCII
  const kernelSlug = slug === "kaggle-hd" ? "nexus-gpu-hd" : "nexus-gpu";
  const body = {
    id: `${user}/${kernelSlug}`,
    text,
    language: "python",
    kernelType: "script",
    isPrivate: true,
    enableGpu: true,
    enableInternet: true,
    categoryIds: [],
    datasetDataSources: [],
    competitionDataSources: [],
    kernelDataSources: [],
    modelDataSources: [],
  };
  try {
    const res = await fetch("https://www.kaggle.com/api/v1/kernels/push", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Basic " + btoa(`${user}:${key}`),
      },
      body: JSON.stringify(body),
    });
    const t = await res.text().catch(() => "");
    if (!res.ok) return { ok: false, message: `Kaggle API ${res.status}: ${t.slice(0, 200)}` };
    lastStart[slug] = now;
    return { ok: true, message: "Kaggle ligando — sobe em ~1-3 min e se registra sozinho" };
  } catch (e: any) {
    return { ok: false, message: String(e?.message ?? e) };
  }
}
