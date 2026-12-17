// Agentes da clonagem de voz que NÃO gastam a cota de GPU do Hugging Face:
// usam a transcrição gratuita do Groq (Whisper) para
//  1) descobrir o idioma da amostra (amostra em outro idioma → cfg 0, sem sotaque);
//  2) conferir cada parte gerada contra o texto pedido (parte embolada → refaz uma vez).
// Sem chave do Groq, a clonagem segue normalmente, só sem esses agentes.

const GROQ_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const WHISPER_MODEL = "whisper-large-v3-turbo";

/** Whisper devolve o idioma por extenso; a Nexus usa o código de 2 letras. */
const LANG_CODES: Record<string, string> = {
  portuguese: "pt",
  english: "en",
  spanish: "es",
  japanese: "ja",
  french: "fr",
  german: "de",
  italian: "it",
  chinese: "zh",
  korean: "ko",
  russian: "ru",
  arabic: "ar",
  hindi: "hi",
  dutch: "nl",
  polish: "pl",
  turkish: "tr",
};

export const LANG_NAMES_PT: Record<string, string> = {
  pt: "português",
  en: "inglês",
  es: "espanhol",
  ja: "japonês",
  fr: "francês",
  de: "alemão",
  it: "italiano",
  zh: "chinês",
  ko: "coreano",
  ru: "russo",
};

export function langCode(whisperLang: string | null | undefined): string | null {
  if (!whisperLang) return null;
  const l = whisperLang.trim().toLowerCase();
  if (l.length === 2) return l;
  return LANG_CODES[l] ?? null;
}

export async function groqKey(admin: any): Promise<string | null> {
  const env = process.env.GROQ_API_KEY?.trim();
  if (env) return env;
  try {
    const { data } = await admin
      .from("providers")
      .select("secret_name, enabled")
      .eq("slug", "groq")
      .maybeSingle();
    const name = String(data?.secret_name ?? "").trim();
    if (!name) return null;
    if (/^gsk_[A-Za-z0-9]{20,}$/.test(name)) return name;
    return process.env[name]?.trim() || null;
  } catch {
    return null;
  }
}

export async function transcribe(
  key: string,
  bytes: Uint8Array,
  mime: string,
  language?: string,
  model: string = WHISPER_MODEL,
  url: string = GROQ_URL,
): Promise<{ text: string; language: string | null }> {
  const fd = new FormData();
  const ext = mime.includes("wav") ? "wav" : mime.includes("mpeg") ? "mp3" : "audio";
  fd.append("file", new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime }), `voz.${ext}`);
  fd.append("model", model);
  fd.append("response_format", "verbose_json");
  fd.append("temperature", "0");
  if (language) fd.append("language", language);
  const r = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: fd,
  });
  if (!r.ok) throw new Error(`groq_${r.status}`);
  const j: any = await r.json();
  return { text: String(j.text ?? ""), language: langCode(j.language) };
}

function normWords(s: string): string[] {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** Semelhança 0–1 entre o texto pedido e o que foi ouvido (distância de edição por palavras). */
export function textSimilarity(expected: string, heard: string): number {
  const a = normWords(expected);
  const b = normWords(heard);
  if (!a.length) return 1;
  if (!b.length) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return Math.max(0, 1 - prev[b.length] / Math.max(a.length, b.length));
}

/** Abaixo disso a parte é considerada embolada e é refeita uma vez. */
export const REVIEW_MIN_SCORE = 0.75;

export interface SttTarget {
  key: string;
  url: string;
  model: string;
  label: string;
}

/**
 * Onde transcrever: o escolhido em IA → Especialidades → Transcrição (Groq ou OmniRoute,
 * sempre gratuito) ou, sem escolha, o Whisper do Groq.
 */
export async function sttTarget(admin: any): Promise<SttTarget | null> {
  try {
    const { specialtyTargets } = await import("../ai/routes.server");
    for (const t of await specialtyTargets(admin, "stt")) {
      if (t.provider_slug === "omniroute") {
        const { omniSttEndpoint } = await import("../ai/omni-media.server");
        const ep = omniSttEndpoint();
        if (ep) return { ...ep, model: t.model_id, label: `OmniRoute · ${t.model_id}` };
      }
      if (t.provider_slug === "groq") {
        const key = await groqKey(admin);
        if (key) return { key, url: GROQ_URL, model: t.model_id, label: `Groq · ${t.model_id}` };
      }
    }
  } catch {
    /* sem rotas: usa o padrão */
  }
  const key = await groqKey(admin);
  return key
    ? { key, url: GROQ_URL, model: WHISPER_MODEL, label: `Groq · ${WHISPER_MODEL}` }
    : null;
}
