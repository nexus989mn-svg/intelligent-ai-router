// Upload Manager — fila lógica de uploads. Persistência em nexus_uploads.

export interface UploadJob {
  id?: string;
  target: string;
  filename?: string;
  status: "pending" | "running" | "done" | "failed";
  bytes?: number;
  metadata?: Record<string, unknown>;
}

export function createUploadJob(target: string, filename?: string): UploadJob {
  return { target, filename, status: "pending" };
}

export function markUploading(job: UploadJob): UploadJob {
  return { ...job, status: "running" };
}

export function markUploaded(job: UploadJob, bytes?: number): UploadJob {
  return { ...job, status: "done", bytes };
}

export function markUploadFailed(job: UploadJob, error: string): UploadJob {
  return { ...job, status: "failed", metadata: { ...(job.metadata ?? {}), error } };
}
