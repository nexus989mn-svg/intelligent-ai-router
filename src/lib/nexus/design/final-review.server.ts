/** Explicit operator approval never reruns generation or removes existing assets. */
export async function approveFinalDesign(admin: any, jobId: string, userId: string) {
  const { data: job, error } = await admin.from("design_jobs").select("status, stage, spec, art_direction, progress, source").eq("id", jobId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!job || job.status !== "review" || job.stage !== "awaiting_final_review") throw new Error("Este pedido não aguarda aprovação das peças");
  const { data: assets, error: assetError } = await admin.from("design_assets").select("page, url").eq("job_id", jobId);
  if (assetError) throw new Error(assetError.message);
  const pages = job.art_direction?.pages;
  if (!Array.isArray(pages) || !pages.length || !pages.every((page: any) => assets?.some((asset: any) => asset.page === page.page && asset.url))) throw new Error("Não é possível aprovar: há peças ausentes");
  const progress = Array.isArray(job.progress) ? job.progress : [];
  const { data: updated, error: updateError } = await admin.from("design_jobs").update({
    status: "completed", stage: "completed", error: null, finished_at: new Date().toISOString(),
    progress: [...progress, { at: new Date().toISOString(), stage: "completed", message: "Peças aprovadas visualmente pelo operador", approved_by: userId }].slice(-40),
  }).eq("id", jobId).eq("status", "review").eq("stage", "awaiting_final_review").select("id").maybeSingle();
  if (updateError) throw new Error(updateError.message);
  if (!updated) throw new Error("O pedido mudou durante a revisão. Atualize a tela.");
  const { logActivity } = await import("../activity-log.server");
  await logActivity(admin, { queue: "designer", caller: job.source ?? "panel", provider: "human-review", model: "final-art", success: true, latencyMs: 0, status: "completed" });
  return { jobId, status: "completed" };
}