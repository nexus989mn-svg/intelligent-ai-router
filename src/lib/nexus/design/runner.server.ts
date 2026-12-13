// Nexus Design — fila própria de criação (multiempresa).
// Regras: FIFO por prioridade + ordem de chegada, no máximo 2 pedidos em
// execução, cada entrega volta amarrada ao id do pedido, company_id e
// client_ref para nunca entregar em rota errada.
// Extras: linha do tempo ao vivo (stage/progress) e modo de interceptação,
// onde o pedido para na direção de arte para revisão manual.

import { checklist, parseBrief, validateDesignContent, type DesignSpec } from "./brief";
import { designDeliveryStatus } from "./delivery";
import { buildArtDirection, type ArtDirection } from "./director.server";
import { gatherReferences } from "./references.server";
import type { DesignReference } from "./references.server";
import { analyzeDesignWithNexus } from "./analyst.server";
import { usesPriceTable } from "./price-table";

export const MAX_CONCURRENT = 2;

const SIZE: Record<DesignSpec["format"], { width: number; height: number }> = {
  square: { width: 1024, height: 1024 },
  story: { width: 768, height: 1344 },
  a4: { width: 896, height: 1280 },
  wide: { width: 1344, height: 768 },
};

export interface DesignRunResult {
  jobId: string;
  status: "completed" | "partial" | "failed" | "review";
  kind: string;
  clientRef: string | null;
  companyId: string | null;
  conversationId: string | null;
  assets: {
    page: number;
    label: string;
    url: string | null;
    mime?: string | null;
    model?: string;
    provider?: string;
  }[];
  artDirection: Record<string, any> | null;
  references: { source: string; url: string; title: string; image_url?: string }[];
  checklist: string[];
  callback?: { delivered: boolean; status?: number; error?: string };
  error?: string;
  qualityWarnings?: string[];
}

async function notify(url: string | null, payload: DesignRunResult) {
  if (!url) return { delivered: false, error: "callback_url não informado" };
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000),
      });
      if (response.ok) return { delivered: true, status: response.status };
      if (response.status !== 429 && response.status < 500) {
        return {
          delivered: false,
          status: response.status,
          error: `callback HTTP ${response.status}`,
        };
      }
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 1_000 * 2 ** attempt));
      else
        return {
          delivered: false,
          status: response.status,
          error: `callback HTTP ${response.status}`,
        };
    } catch (error) {
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 1_000 * 2 ** attempt));
        continue;
      }
      return { delivered: false, error: error instanceof Error ? error.message : String(error) };
    }
  }
  return { delivered: false, error: "callback não confirmado" };
}

/** Registra uma etapa na linha do tempo ao vivo do pedido. */
async function step(
  admin: any,
  jobId: string,
  stage: string,
  message: string,
  extra: Record<string, any> = {},
) {
  const { data } = await admin.from("design_jobs").select("progress").eq("id", jobId).maybeSingle();
  const progress = Array.isArray(data?.progress) ? data.progress : [];
  progress.push({ at: new Date().toISOString(), stage, message });
  await admin
    .from("design_jobs")
    .update({ stage, progress: progress.slice(-40) as any, ...extra })
    .eq("id", jobId);
}

function buildPrompt(spec: DesignSpec, direction: ArtDirection, page: { prompt: string }) {
  const requestedSymbols = direction.visualDetails?.join("; ") ?? "";
  return [
    page.prompt,
    spec.kind === "catalog" || spec.kind === "menu"
      ? `Create an original editorial supporting photograph or illustration for a ${spec.niche} ${spec.kind}; it will occupy a separate image panel, NOT the background behind text. Show only the page's actual subjects, never a generic shop scene, product sheet with fake labels, or invented merchandise`
      : `Create only the photographic or illustrative background for a ${spec.kind} in the ${spec.niche} market`,
    `color palette ${direction.palette.join(" ")}`,
    `layout ${direction.layout}`,
    (direction.recipe ?? []).length
      ? `art direction decisions: ${direction.recipe.join("; ")}`
      : "",
    `professional ${direction.styleWords.join(" ")} art direction, original scene informed by references but never copied from a template`,
    requestedSymbols ? `specific visual symbols and craft details: ${requestedSymbols}` : "",
    direction.referenceSummary
      ? `reference-derived visual decisions: ${direction.referenceSummary}`
      : "",
    "ABSOLUTELY NO TEXT, letters, words, numbers, typography, logos, watermarks, signatures, template badges, interface elements, UI, buttons, browser frames, stock-photo overlays, Canva-style clipart, Pinterest marks, or AI-generator marks. Produce only a raw photographic or artistic background",
    spec.kind === "catalog" || spec.kind === "menu"
      ? "Use art-directed material, color, light and styling from the references; exact catalog information is set in a separate editorial grid, never on top of this image"
      : "Leave the planned negative space unobstructed because exact client content will be typeset separately",
    `avoid: ${direction.negative}`,
  ]
    .filter(Boolean)
    .join(". ");
}

async function produce(
  admin: any,
  job: any,
  spec: DesignSpec,
  direction: ArtDirection,
  page: { page: number; label: string; prompt: string },
  promptOverride?: string,
  references: DesignReference[] = [],
) {
  const size = SIZE[spec.format];
  const kind = spec.kind === "video" ? "video" : "image";
  // Skill de prompt: curto, em inglês e sem texto (o compositor escreve o texto literal).
  const prompt =
    promptOverride?.trim() ||
    (process.env["DESIGN_LEGACY_PROMPT"] === "1"
      ? buildPrompt(spec, direction, page)
      : await (
          await import("./prompt-writer.server")
        )
          .writeImagePrompt(admin, spec, direction, page)
          .catch(() => buildPrompt(spec, direction, page)));
  let media: {
    url?: string | null;
    mime?: string | null;
    model?: string;
    provider?: string;
  } | null = null;
  let approved = false;
  const noPhoto = /sem (?:foto|imagem|fotografia)/i.test(spec.notes ?? "");

  if (kind === "image" && usesPriceTable(spec)) {
    const { composeDesignAsset } = await import("./composer.server");
    media = await composeDesignAsset(admin, {
      spec,
      direction,
      page,
      width: size.width,
      height: size.height,
    });
    await step(
      admin,
      job.id,
      "producing",
      `${page.label}: tabela diagramada em células, com itens e preços literais; sem gerador de imagem`,
    );
  }

  // Arte com texto desenhado pela IA gratuita erra letras e preços: fica desligada por padrão.
  // Para religar: variável DESIGN_TEXT_BY_AI=1.
  const textByAi = process.env["DESIGN_TEXT_BY_AI"] === "1";
  if (kind === "image" && !media && !promptOverride && !noPhoto && textByAi) {
    // 1º caminho: direção da IA principal Nexus + gerador não pago da fila de mídia
    // recebendo as referências reais como imagens; inspeção e correção limitadas.
    const { createFinalArt } = await import("./final-art.server");
    const art = await createFinalArt(admin, {
      spec,
      direction,
      page,
      width: size.width,
      height: size.height,
      references,
      onStep: (stage, message) => step(admin, job.id, stage, message),
    });
    await step(
      admin,
      job.id,
      "final_art",
      `${page.label}: ${art.attempts.length} tentativa(s) · melhor ${art.score}/10 · referências usadas: ${art.referencesUsed.length}${art.terminal ? ` · engine indisponível: ${art.terminal.slice(0, 120)}` : ""}`,
    );
    if (art.url) {
      media = { url: art.url, mime: "image/png", model: art.model, provider: art.provider };
      approved = art.approved;
    }
  }

  if (kind === "image" && !media) {
    // Ordem de criação: 1) provedores da aba Provedores (Gateway Nexus de imagem),
    // 2) correção na mesma fila, 3) composição vetorial local sem tokens.
    const { runMedia } = await import("../media/router");
    const { reviewGeneratedVisual } = await import("./reviewer.server");
    const { composeDesignAsset } = await import("./composer.server");
    const engines: { name: string; only?: string[]; exclude?: string[] }[] = [
      { name: "gateway", exclude: ["lovable-ai"] },
      { name: "gateway-correção", exclude: ["lovable-ai"] },
    ];
    let correction = "";
    let best: { url: string; model?: string; provider?: string; score: number } | null = null;
    const noImageRequested = /sem (?:foto|imagem|fotografia)/i.test(spec.notes ?? "");
    for (const engine of noImageRequested ? [] : engines) {
      const generated = await runMedia(admin, {
        kind: "image",
        prompt: correction ? `${prompt}. MANDATORY FIX FROM ART REVIEW: ${correction}` : prompt,
        width: size.width,
        height: size.height,
        source: `design:${job.id}`,
        createdBy: job.created_by ?? null,
        maxAttempts: 4,
        minQuality: 0.8,
        preferQuality: true,
        allowKeyless: false,
        excludeProviders: engine.exclude,
        onlyProviders: engine.only,
      });
      if (!generated.ok || !generated.url) {
        await step(
          admin,
          job.id,
          "producing",
          `${page.label}: ${engine.name} sem imagem (${(generated.error ?? "").slice(0, 120)})`,
        );
        continue;
      }
      const review = await reviewGeneratedVisual(admin, {
        imageUrl: generated.url,
        spec,
        direction,
      });
      await step(
        admin,
        job.id,
        "reviewing",
        `${page.label}: ${generated.provider}/${generated.model} · revisão ${review.skipped ? "indisponível" : `${review.score}/10 (${review.reviewer})`}`,
      );
      // Keep generated pixels even when the quality report recommends a correction.
      if (!best || review.score >= best.score)
        best = {
          url: generated.url,
          model: generated.model,
          provider: generated.provider,
          score: review.score,
        };
      if (review.approved) {
        best = {
          url: generated.url,
          model: generated.model,
          provider: generated.provider,
          score: review.score,
        };
        break;
      }
      correction = `${review.problems.join("; ")}. ${review.correction}`.slice(0, 700);
    }
    const base = best;
    try {
      media = await composeDesignAsset(admin, {
        spec,
        direction,
        page,
        width: size.width,
        height: size.height,
        baseImageUrl: base?.url,
        sourceModel: base?.model,
        sourceProvider: base?.provider,
      });
    } catch (error) {
      if (!base) throw error;
      // A base não pôde ser incorporada: entrega a composição vetorial própria.
      await step(
        admin,
        job.id,
        "producing",
        `${page.label}: base recusada na composição, usando criação vetorial própria`,
      );
      media = await composeDesignAsset(admin, {
        spec,
        direction,
        page,
        width: size.width,
        height: size.height,
      });
    }
    if (!base)
      await step(
        admin,
        job.id,
        "producing",
        noImageRequested
          ? `${page.label}: pedido sem foto respeitado, diagramação vetorial`
          : `${page.label}: geradores indisponíveis, criação vetorial própria sem tokens`,
      );
    if ((spec.kind === "catalog" || spec.kind === "menu") && media?.url) {
      await step(
        admin,
        job.id,
        "quality_note",
        `${page.label}: conteúdo e limites verificados; entrega sem aprovação humana obrigatória, qualidade visual não certificada`,
      );
    }
  }

  if (!media && kind === "video") {
    const { runMedia } = await import("../media/router");
    media = await runMedia(admin, {
      kind: "video",
      prompt,
      width: size.width,
      height: size.height,
      source: `design:${job.source ?? "panel"}`,
      createdBy: job.created_by ?? null,
    });
  }

  if (!media?.url)
    throw new Error(
      "A geração não produziu uma imagem ou vídeo válido; nenhuma alternativa com marca d'água foi utilizada",
    );

  const { error: assetError } = await admin.from("design_assets").insert({
    job_id: job.id,
    label: page.label,
    page: page.page,
    kind,
    url: media.url ?? null,
    mime: media.mime ?? null,
    model: media.model ?? null,
    provider_slug: media.provider ?? null,
    prompt,
  });
  if (assetError) throw new Error(`Falha ao salvar a peça: ${assetError.message}`);

  return { media, prompt, kind, approved };
}

function specOf(job: any) {
  return parseBrief(String(job.brief ?? ""), {
    ...(job.spec ?? {}),
    kind: job.kind,
    niche: job.niche ?? undefined,
  });
}

/** Executa um pedido já registrado na fila. resume = seguir após revisão. */
export async function runDesignJob(
  admin: any,
  jobId: string,
  opts: { resume?: boolean } = {},
): Promise<DesignRunResult> {
  const { data: job } = await admin.from("design_jobs").select("*").eq("id", jobId).maybeSingle();
  if (!job) throw new Error("Pedido não encontrado");
  if (job.status === "review") {
    const { data: existing } = await admin.from("design_assets").select("url").eq("job_id", jobId);
    if (existing?.some((asset: any) => asset.url))
      throw new Error(
        "A arte já foi criada. Revise as peças e use Aprovar peças; executar novamente apagaria a criação atual.",
      );
  }
  const runStarted = Date.now();

  await admin
    .from("design_jobs")
    .update({
      status: "running",
      started_at: new Date().toISOString(),
      attempts: (job.attempts ?? 0) + 1,
    })
    .eq("id", jobId);

  const spec = specOf(job);

  const result: DesignRunResult = {
    jobId,
    status: "failed",
    kind: spec.kind,
    clientRef: job.client_ref ?? null,
    companyId: job.company_id ?? null,
    conversationId: job.conversation_id ?? null,
    assets: [],
    artDirection: null,
    references: [],
    checklist: checklist(spec),
  };

  try {
    const invalid = validateDesignContent(spec);
    if (invalid) throw new Error(`${invalid.code}: ${invalid.message}`);
    let direction: ArtDirection;
    let visualReferences: DesignReference[] = [];

    if (opts.resume && job.art_direction) {
      direction = job.art_direction as ArtDirection;
      result.references = Array.isArray(job.refs) ? (job.refs as any) : [];
      visualReferences = (Array.isArray(job.refs) ? job.refs : [])
        .filter((reference: any) => reference?.image_url)
        .map((reference: any) => ({
          source: String(reference.source ?? "reference"),
          url: String(reference.url ?? reference.image_url),
          title: String(reference.title ?? spec.niche),
          keywords: [spec.niche, spec.kind],
          verified: true,
          imageUrl: String(reference.image_url),
        }));
      await step(admin, jobId, "resumed", "Direção aprovada pelo operador — produzindo peças");
    } else {
      await step(admin, jobId, "researching", "Pesquisando referências reais nas fontes de design");
      const harvest = await gatherReferences(spec, jobId);
      visualReferences = harvest.refs;
      const verifiedReferences = harvest.refs.filter(
        (reference) => reference.verified === true,
      ).length;
      await step(
        admin,
        jobId,
        "references",
        `${verifiedReferences} referência(s) visuais verificadas no navegador · estilos: ${harvest.styleWords.join(", ")}`,
      );

      await step(
        admin,
        jobId,
        "art_direction",
        "Montando direção de arte a partir das referências",
      );
      const nexusAnalysis = await analyzeDesignWithNexus(admin, spec, harvest);
      await step(
        admin,
        jobId,
        "reference_analysis",
        `Análise das referências · ${nexusAnalysis.provider} · ${nexusAnalysis.model}${nexusAnalysis.attempts?.length ? ` (tentativas anteriores: ${nexusAnalysis.attempts.join(" | ").slice(0, 300)})` : ""}`,
      );
      direction = await buildArtDirection(
        spec,
        harvest.refs,
        harvest.styleWords,
        harvest.moodboard,
        harvest.paletteHints,
        nexusAnalysis,
      );
      direction.checklist = checklist(spec);
      result.references = harvest.refs.map((r) => ({
        source: r.source,
        url: r.url,
        title: r.title,
        image_url: r.imageUrl,
      }));

      await admin
        .from("design_jobs")
        .update({ refs: result.references as any, art_direction: direction as any })
        .eq("id", jobId);

      if (job.intercept) {
        result.artDirection = direction as any;
        result.status = "review";
        await admin.from("design_jobs").update({ status: "review" }).eq("id", jobId);
        await step(admin, jobId, "awaiting_review", "Aguardando revisão manual da direção de arte");
        return result;
      }
    }

    result.artDirection = direction as any;

    // Limpa peças anteriores para uma nova rodada completa.
    await admin.from("design_assets").delete().eq("job_id", jobId);

    const pageErrors: string[] = [];
    let unapproved = 0;
    for (const page of direction.pages) {
      await step(
        admin,
        jobId,
        "producing",
        `Criando ${page.label} (${page.page}/${direction.pages.length})`,
      );
      try {
        const { media, approved } = await produce(
          admin,
          job,
          spec,
          direction,
          page,
          undefined,
          visualReferences,
        );
        if (!approved) unapproved++;
        result.assets.push({
          page: page.page,
          label: page.label,
          url: media.url ?? null,
          mime: media.mime ?? null,
          model: media.model,
          provider: media.provider,
        });
        await step(
          admin,
          jobId,
          "produced",
          `${page.label} pronta${media.model ? ` · ${media.model}` : ""}`,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        pageErrors.push(`${page.label}: ${message}`);
        result.assets.push({ page: page.page, label: page.label, url: null });
        await step(admin, jobId, "page_failed", `${page.label} falhou: ${message}`);
      }
    }

    const ok = result.assets.filter((a) => a.url).length;
    result.status = designDeliveryStatus(result.assets, direction.pages.length);
    if (unapproved > 0) {
      result.qualityWarnings = [
        `${unapproved} peça(s) sem certificação visual automática; imagens entregues sem exigir aprovação humana.`,
      ];
      await step(admin, jobId, "quality_note", result.qualityWarnings[0]);
    }
    if (pageErrors.length) result.error = pageErrors.join(" | ");
    if (result.status === "failed" && !result.error) result.error = "Nenhuma peça pôde ser gerada";

    await admin
      .from("design_jobs")
      .update({
        status: result.status,
        stage: result.status,
        error: result.error ?? null,
        finished_at: new Date().toISOString(),
      })
      .eq("id", jobId);
    await step(admin, jobId, result.status, `Entrega ${result.status} · ${ok} peça(s)`);
  } catch (e) {
    result.error = e instanceof Error ? e.message : String(e);
    const completedAssets = result.assets.filter((asset) => asset.url);
    result.status = completedAssets.length > 0 ? "partial" : "failed";
    await admin
      .from("design_jobs")
      .update({
        status: result.status,
        stage: result.status,
        error: result.error,
        finished_at: new Date().toISOString(),
      })
      .eq("id", jobId);
  }

  {
    const { logActivity } = await import("../activity-log.server");
    await logActivity(admin, {
      queue: "designer",
      caller: job.source ?? "panel",
      provider: "designer",
      model: `${spec.kind}/${spec.niche}`,
      success: result.status === "completed",
      latencyMs: Date.now() - runStarted,
      status: result.status,
      error: result.error ?? null,
    });
  }
  result.callback = job.callback_url
    ? await notify(job.callback_url, {
        ...result,
        image_url: result.assets.find((asset) => asset.url)?.url ?? null,
        job_id: result.jobId,
        client_ref: result.clientRef,
        company_id: result.companyId,
        conversation_id: result.conversationId,
      } as DesignRunResult)
    : { delivered: false, error: "sem callback: resultado entregue na resposta da chamada" };
  const { data: stored } = await admin
    .from("design_jobs")
    .select("progress")
    .eq("id", jobId)
    .maybeSingle();
  const callbackProgress = Array.isArray(stored?.progress) ? stored.progress : [];
  callbackProgress.push({
    at: new Date().toISOString(),
    stage: "callback",
    message: result.callback.delivered
      ? "Entrega enviada ao n8n"
      : job.callback_url
        ? `Entrega disponível pela API; callback não confirmado: ${result.callback.error}`
        : "Resultado devolvido na própria resposta da chamada",
  });
  await admin
    .from("design_jobs")
    .update({ progress: callbackProgress.slice(-40) as any })
    .eq("id", jobId);
  return result;
}

/** Recria uma única peça (correção manual), opcionalmente com prompt editado. */
export async function regenerateDesignPage(
  admin: any,
  jobId: string,
  page: number,
  promptOverride?: string,
) {
  const { data: job } = await admin.from("design_jobs").select("*").eq("id", jobId).maybeSingle();
  if (!job) throw new Error("Pedido não encontrado");
  const direction = (job.art_direction ?? null) as ArtDirection | null;
  if (!direction) throw new Error("Direção de arte ainda não existe");
  const spec = specOf(job);
  const target =
    direction.pages.find((p) => Number(p.page) === Number(page)) ??
    ({ page, label: `peça ${page}`, prompt: "" } as any);

  await step(admin, jobId, "producing", `Recriando ${target.label}`);
  await admin.from("design_assets").delete().eq("job_id", jobId).eq("page", page);
  const { media } = await produce(admin, job, spec, direction, target, promptOverride);
  await step(
    admin,
    jobId,
    job.status ?? "running",
    `${target.label} ${media.url ? "recriada" : "falhou"}`,
  );
  return {
    page,
    url: media.url ?? null,
    model: media.model ?? null,
    provider: media.provider ?? null,
  };
}

/** Processa a fila respeitando prioridade, ordem de chegada e concorrência. */
export async function processDesignQueue(admin: any, max = MAX_CONCURRENT) {
  // Libera vagas presas por execuções interrompidas (ex.: aba fechada, timeout do servidor).
  await admin
    .from("design_jobs")
    .update({
      status: "failed",
      stage: "failed",
      error: "Execução interrompida; reenvie o pedido",
      finished_at: new Date().toISOString(),
    })
    .eq("status", "running")
    .lt("started_at", new Date(Date.now() - 15 * 60_000).toISOString());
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

  // Reserva atômica: só executa quem conseguir mudar queued → running (evita execução dupla).
  const claimed: string[] = [];
  for (const row of queued ?? []) {
    const { data: won } = await admin
      .from("design_jobs")
      .update({ status: "running", started_at: new Date().toISOString() })
      .eq("id", row.id)
      .eq("status", "queued")
      .select("id")
      .maybeSingle();
    if (won) claimed.push(row.id);
  }
  const settled = await Promise.allSettled(claimed.map((id) => runDesignJob(admin, id)));
  const results = settled
    .filter(
      (entry): entry is PromiseFulfilledResult<DesignRunResult> => entry.status === "fulfilled",
    )
    .map((entry) => entry.value);
  return { started: results.length, results };
}
