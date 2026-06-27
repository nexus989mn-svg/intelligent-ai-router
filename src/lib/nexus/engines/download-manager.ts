// Download Manager — fila lógica de downloads. Persistência em nexus_downloads.

export interface DownloadJob {
  id?: string;
  url: string;
  filename?: string;
  status: "pending" | "running" | "done" | "failed";
  bytes?: number;
  metadata?: Record<string, unknown>;
}

export function createDownloadJob(url: string, filename?: string): DownloadJob {
  return { url, filename, status: "pending" };
}

export function markRunning(job: DownloadJob): DownloadJob {
  return { ...job, status: "running" };
}

export function markDone(job: DownloadJob, bytes?: number): DownloadJob {
  return { ...job, status: "done", bytes };
}

export function markFailed(job: DownloadJob, error: string): DownloadJob {
  return { ...job, status: "failed", metadata: { ...(job.metadata ?? {}), error } };
}
