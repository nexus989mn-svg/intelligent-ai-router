/** Delivery depends on saved assets, not on a human quality approval. */
export function designDeliveryStatus(assets: { url?: string | null }[], expectedPages: number): "completed" | "partial" | "failed" {
  const generated = assets.filter((asset) => Boolean(asset.url)).length;
  return generated >= expectedPages && expectedPages > 0 ? "completed" : generated > 0 ? "partial" : "failed";
}

/** Older quality-review jobs already have deliverable artwork. Interception stays explicit. */
export function publicDesignStatus(job: { status?: string; stage?: string; art_direction?: { pages?: unknown[] } | null; spec?: { pages?: number } | null }, assets: { url?: string | null }[]): string {
  if (job.status !== "review" || job.stage !== "awaiting_final_review") return job.status ?? "queued";
  const pages = job.art_direction?.pages?.length || job.spec?.pages || assets.length;
  return designDeliveryStatus(assets, pages);
}