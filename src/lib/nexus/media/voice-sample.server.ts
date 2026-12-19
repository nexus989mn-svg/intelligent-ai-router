const BUCKET = "nexus-media";
export const VOICE_SAMPLE_TTL_SECONDS = 300;

export function voiceStoragePath(sampleUrl: string) {
  if (sampleUrl.startsWith(`storage://${BUCKET}/`))
    return sampleUrl.slice(`storage://${BUCKET}/`.length);
  try {
    const url = new URL(sampleUrl);
    const match = new RegExp(`/object/sign/${BUCKET}/(.+)$`).exec(url.pathname);
    return match?.[1] ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

/** Keeps private voice samples behind short-lived links, renewed only for an authorized job. */
export async function freshVoiceSampleUrl(admin: any, sampleUrl: string) {
  const path = voiceStoragePath(sampleUrl);
  if (!path) return sampleUrl;
  const { data, error } = await admin.storage
    .from(BUCKET)
    .createSignedUrl(path, VOICE_SAMPLE_TTL_SECONDS);
  if (error || !data?.signedUrl) throw new Error("voice_sample_unavailable");
  return data.signedUrl as string;
}
