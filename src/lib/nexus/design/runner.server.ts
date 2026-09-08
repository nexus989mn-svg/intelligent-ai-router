// Nexus Design — fila própria de criação (multiempresa).
// Regras: FIFO por prioridade + ordem de chegada, no máximo 2 pedidos em
// execução, cada entrega volta amarrada ao id do pedido, company_id e
// client_ref para nunca entregar em rota errada.

import { checklist, parseBrief, type DesignSpec } from "./brief";
import { buildArtDirection } from "./director.server";
import { gatherReferences } from "./references.server";

export const MAX_CONCURRENT = 2;

const SIZE: Record<DesignSpec["format"], { width: number; height: number }> = {
  square: { width: 1024, height: 1024 },
  story: { width: 768, height: 1344 },
  a4: { width: 896, height: 1280 },
  wide: { width: 1344, height: 768 },
};

export interface DesignRunResult {
  jobId: string;
  status: "completed" | "partial" | "failed";
  kind: string;
  clientRef: string | null;
  companyId: string | null;
  assets: { page: number; label: string; url: string | null; model?: string; provider?: string }[];
  artDirection: Record<string, any> | null;
  references: { source: string; url: string; title: string }[];
  checklist: string[];
  error?: string;
}

async function notify(url: string | null, payload: DesignRunResult) {
  if (!url) return;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    /* callback do n8n indisponível — resultado permanece consultável pela API */
  }
}

/** Executa um pedido já registrado na fila. */
export async function runDesignJob(admin: any, jobId: string): Promise<DesignRunResult> {
  const { data: job } = await admin.from("design_jobs").select("*").eq("id", jobId).maybeSingle();
  if (!job) throw new Error("Pedido não encontrado");

  await admin
    .from("design_jobs")
    .update({ status: "running", started_at: new Date().toISOString(), attempts: (job.attempts ?? 0) + 1 })
    .eq("id", jobId);

  const spec = parseBrief(String(job.brief ?? ""), {
    ...(job.spec ?? {}),
    kind: job.kind,
    niche: job.niche ?? undefined,
  });

  const result: DesignRunResult = {
    jobId,
    status: "failed",
    kind: spec.kind,
    clientRef: job.client_ref ?? null,
    companyId: job.company_id ?? null,
    assets: [],
    artDirection: null,
    references: [],
    checklist: checklist(spec),
  };

  try {
    // 1) Referências antes de criar qualquer coisa.
    const { refs, styleWords } = await gatherReferences(spec);
    // 2) Direção de arte detalhada.
    const direction = await buildArtDirection(spec, refs, styleWords);
    direction.checklist = checklist(spec);
    result.artDirection = direction;
    result.references = refs.map((r) => ({ source: r.source, url: r.url, title: r.title }));

    await admin
      .from("design_jobs")
      .update({ refs: result.references as any, art_direction: direction as any })
      .eq("id", jobId);

    // 3) Produção peça por peça, na ordem do pedido.
    const { runMedia } = await import("../media/router");
    const size = SIZE[spec.format];
    const kind = spec.kind === "video" ? "video" : "image";

    for (const page of direction.pages) {
      const prompt = [
        page.prompt,
        spec.brand ? `brand name "${spec.brand}" rendered cleanly` : "",
        spec.items.length ? `featured items: ${spec.items.join(", ")}` : "",
        spec.copy.length ? `headline: ${spec.copy.join(" | ")}` : "",
        spec.contacts.length ? `contact line: ${spec.contacts.join(" · ")}` : "",
        `color palette ${direction.palette.join(" ")}`,
        `typography ${direction.typography}`,
        `layout ${direction.layout}`,
        `award-winning ${direction.styleWords.join(" ")} graphic design, print-ready`,
        `avoid: ${direction.negative}`,
      ]
        .filter(Boolean)
        .join(". ");

      let media: { url?: string | null; mime?: string | null; model?: string; provider?: string } | null = null;

      // Peças gráficas exigem tipografia e layout: primeiro o modelo de alta
      // fidelidade; se ele falhar, volta para a fila gratuita de mídia.
      if (kind === "image") {
        const { generateDesignImage } = await import("./image.server");
        const hq = await generateDesignImage(admin, {
          prompt: `${prompt}. Editorial print layout with real readable typography, balanced margins and hierarchy`,
          width: size.width,
          height: size.height,
        });
        if (hq.url) media = hq;
      }

      if (!media) {
        media = await runMedia(admin, {
          kind: kind as any,
          prompt,
          width: size.width,
          height: size.height,
          source: `design:${job.source ?? "panel"}`,
          createdBy: job.created_by ?? null,
        });
      }

      await admin.from("design_assets").insert({
        job_id: jobId,
        label: page.label,
        page: page.page,
        kind,
        url: media.url ?? null,
        mime: media.mime ?? null,
        model: media.model ?? null,
        provider_slug: media.provider ?? null,
        prompt,
      });

      result.assets.push({
        page: page.page,
        label: page.label,
        url: media.url ?? null,
        model: media.model,
        provider: media.provider,
      });
    }

    const ok = result.assets.filter((a) => a.url).length;
    result.status = ok === result.assets.length && ok > 0 ? "completed" : ok > 0 ? "partial" : "failed";
    if (result.status === "failed") result.error = "Nenhuma peça pôde ser gerada";

    await admin
      .from("design_jobs")
      .update({
        status: result.status,
        error: result.error ?? null,
        finished_at: new Date().toISOString(),
      })
      .eq("id", jobId);
  } catch (e) {
    result.error = e instanceof Error ? e.message : String(e);
    await admin
      .from("design_jobs")
      .update({ status: "failed", error: result.error, finished_at: new Date().toISOString() })
      .eq("id", jobId);
  }

  await notify(job.callback_url ?? null, result);
  return result;
}

/** Processa a fila respeitando prioridade, ordem de chegada e concorrência. */
export async function processDesignQueue(admin: any, max = MAX_CONCURRENT) {
  const { count } = await admin
    .from("design_jobs")
    .select("id", { count: "exact", head: true })
    .eq("status", "running");
  const free = Math.max(0, max - (count ?? 0));
  if (free === 0) return { started: 0, results: [] as DesignRunResult[] };

  const { data: queued } = await admin
    .from("design_jobs")
    .select("id")
    .eq("status", "queued")
    .order("priority", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(free);

  const results: DesignRunResult[] = [];
  for (const row of queued ?? []) {
    results.push(await runDesignJob(admin, row.id));
  }
  return { started: results.length, results };
}
