// Cota de GPU grátis (ZeroGPU) do Hugging Face: a mesma conta é usada pela clonagem de voz e
// pelo gerador 3D. Estas funções transformam o erro em inglês num aviso claro em português.

const QUOTA_RE = /zerogpu|gpu quota|runs limit|exceeded your .*quota/i;

/** Segundos até a cota voltar, lidos de "Try again in 7:32:21" (ou "in 45:10", "in 30s"). */
export function hfQuotaWaitSeconds(msg: string): number | null {
  const hms = msg.match(/try again in (\d{1,2}):(\d{2}):(\d{2})/i);
  if (hms) return Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3]);
  const ms = msg.match(/try again in (\d{1,2}):(\d{2})\b/i);
  if (ms) return Number(ms[1]) * 60 + Number(ms[2]);
  const s = msg.match(/try again in (\d+)\s*s/i);
  if (s) return Number(s[1]);
  return null;
}

export function isHfQuotaError(msg: string): boolean {
  return QUOTA_RE.test(msg);
}

export function formatWait(sec: number): string {
  if (sec < 90) return `${Math.max(1, Math.round(sec))} s`;
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h}h${String(rest).padStart(2, "0")}` : `${h}h`;
}

/** Aviso em português, ou null se o erro não for de cota. */
export function hfQuotaMessage(msg: string): string | null {
  if (!isHfQuotaError(msg)) return null;
  const wait = hfQuotaWaitSeconds(msg);
  const base =
    "Cota de GPU grátis do Hugging Face esgotada (a mesma usada pela voz clonada e pelo gerador 3D).";
  return wait
    ? `${base} Volta em cerca de ${formatWait(wait)}.`
    : `${base} Volta quando a cota diária renovar.`;
}
