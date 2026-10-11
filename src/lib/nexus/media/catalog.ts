// Media Queue — catálogo de modelos GRATUITOS (ou free-tier) para imagem, vídeo,
// TTS e clonagem de voz, usando SOMENTE provedores já cadastrados no Nexus.
// Aditivo: não altera a fila principal (Gateway) nem a Project Queue.

export type MediaKind = "image" | "video" | "tts" | "voice_clone";

export interface MediaModel {
  /** slug do provedor (tabela providers) */
  provider: string;
  kind: MediaKind;
  model: string;
  label: string;
  /** 0..1 — qualidade estimada */
  quality: number;
  /** 0..1 — velocidade estimada */
  speed: number;
  /** free tier diário renovável */
  free: true;
  /** provedor aberto: não precisa de chave/segredo */
  keyless?: true;
  notes?: string;
}

/** Provedores gratuitos que funcionam sem nenhuma chave de API. */
export const KEYLESS_PROVIDERS: Record<string, string> = {
  pollinations: "https://image.pollinations.ai",
  gtts: "https://translate.google.com",
};

export const MEDIA_MODELS: MediaModel[] = [
  // ---------------- IMAGEM ----------------
  // Pollinations com a chave da aba Provedores: modelos não pagos (paid_only=false)
  // que aceitam imagens de referência no endpoint /v1/images/edits.
  {
    provider: "pollinations",
    kind: "image",
    model: "gpt-image-2",
    label: "GPT Image 2 (Pollinations — referências visuais)",
    quality: 0.97,
    speed: 0.6,
    free: true,
    notes: "Aceita até 16 imagens de referência; renderiza tipografia. Requer a chave do Pollinations.",
  },
  {
    provider: "pollinations",
    kind: "image",
    model: "kontext",
    label: "FLUX.1 Kontext Pro (Pollinations — 1 referência)",
    quality: 0.93,
    speed: 0.7,
    free: true,
    notes: "Fotografia realista guiada por 1 referência. Requer a chave do Pollinations.",
  },
  {
    provider: "pollinations",
    kind: "image",
    model: "flux",
    label: "FLUX (Pollinations — sem chave)",
    quality: 0.88,
    speed: 0.9,
    free: true,
    keyless: true,
    notes: "Gratuito e ilimitado, não precisa de chave de API.",
  },
  {
    provider: "pollinations",
    kind: "image",
    model: "turbo",
    label: "Turbo SDXL (Pollinations — sem chave)",
    quality: 0.76,
    speed: 0.96,
    free: true,
    keyless: true,
  },
  {
    provider: "cloudflare",
    kind: "image",
    model: "@cf/black-forest-labs/flux-1-schnell",
    label: "FLUX.1 Schnell (Workers AI)",
    quality: 0.9,
    speed: 0.95,
    free: true,
    notes: "Free tier diário do Workers AI (renova todos os dias).",
  },
  {
    provider: "cloudflare",
    kind: "image",
    model: "@cf/stabilityai/stable-diffusion-xl-base-1.0",
    label: "SDXL Base 1.0 (Workers AI)",
    quality: 0.8,
    speed: 0.7,
    free: true,
  },
  {
    provider: "cloudflare",
    kind: "image",
    model: "@cf/bytedance/stable-diffusion-xl-lightning",
    label: "SDXL Lightning (Workers AI)",
    quality: 0.75,
    speed: 0.98,
    free: true,
  },
  {
    provider: "gemini",
    kind: "image",
    model: "gemini-2.5-flash-image",
    label: "Gemini 2.5 Flash Image",
    quality: 0.92,
    speed: 0.85,
    free: true,
    notes: "Free tier diário do Google AI Studio.",
  },
  {
    provider: "gemini",
    kind: "image",
    model: "gemini-2.0-flash-preview-image-generation",
    label: "Gemini 2.0 Flash Image (preview)",
    quality: 0.82,
    speed: 0.9,
    free: true,
  },
  {
    provider: "deepinfra",
    kind: "image",
    model: "black-forest-labs/FLUX-1-schnell",
    label: "FLUX.1 Schnell (DeepInfra)",
    quality: 0.88,
    speed: 0.9,
    free: true,
    notes: "Usa o crédito gratuito inicial do DeepInfra.",
  },
  {
    provider: "deepinfra",
    kind: "image",
    model: "stabilityai/sdxl-turbo",
    label: "SDXL Turbo (DeepInfra)",
    quality: 0.72,
    speed: 0.95,
    free: true,
  },

  // ---------------- VÍDEO ----------------
  {
    provider: "lovable-ai",
    kind: "video",
    model: "google/gemini-omni-1.1-flash",
    label: "Nexus Intelligent Video",
    quality: 0.99,
    speed: 0.72,
    free: true,
    notes: "Modelo de vídeo acessado pela fila Nexus.",
  },
  {
    provider: "deepinfra",
    kind: "video",
    model: "Lightricks/LTX-Video",
    label: "LTX-Video (texto → vídeo)",
    quality: 0.8,
    speed: 0.6,
    free: true,
  },
  {
    provider: "deepinfra",
    kind: "video",
    model: "Wan-AI/Wan2.1-T2V-1.3B",
    label: "Wan 2.1 T2V 1.3B",
    quality: 0.72,
    speed: 0.5,
    free: true,
  },
  {
    provider: "cloudflare",
    kind: "video",
    model: "@cf/lightricks/ltx-video",
    label: "LTX-Video (Workers AI)",
    quality: 0.7,
    speed: 0.6,
    free: true,
  },

  // ---------------- TTS ----------------
  {
    provider: "gemini",
    kind: "tts",
    model: "gemini-2.5-flash-preview-tts",
    label: "Gemini 2.5 Flash TTS",
    quality: 0.9,
    speed: 0.8,
    free: true,
  },
  {
    provider: "gtts",
    kind: "tts",
    model: "translate-tts",
    label: "Google TTS (sem chave)",
    quality: 0.6,
    speed: 0.98,
    free: true,
    keyless: true,
    notes: "Fallback gratuito sem chave, ideal para textos curtos e avisos.",
  },
  {
    provider: "cloudflare",
    kind: "tts",
    model: "@cf/myshell-ai/melotts",
    label: "MeloTTS (Workers AI)",
    quality: 0.72,
    speed: 0.95,
    free: true,
  },
  {
    provider: "deepinfra",
    kind: "tts",
    model: "hexgrad/Kokoro-82M",
    label: "Kokoro 82M",
    quality: 0.85,
    speed: 0.9,
    free: true,
  },

  // ---------------- CLONAGEM DE VOZ ----------------
  {
    provider: "deepinfra",
    kind: "voice_clone",
    model: "coqui/XTTS-v2",
    label: "XTTS v2 (clone com 6s de áudio)",
    quality: 0.88,
    speed: 0.7,
    free: true,
    notes: "Alternativa gratuita ao clone do ElevenLabs. Precisa de 1 amostra de voz.",
  },
  {
    provider: "deepinfra",
    kind: "voice_clone",
    model: "ResembleAI/chatterbox",
    label: "Chatterbox (clone zero-shot)",
    quality: 0.84,
    speed: 0.75,
    free: true,
  },
];

export function modelsFor(kind: MediaKind): MediaModel[] {
  return MEDIA_MODELS.filter((m) => m.kind === kind);
}

/** Fila 3 = mídia visual (imagem + vídeo). Fila de voz = tts + clone. */
export function queueOf(kind: MediaKind): "media" | "voice" {
  return kind === "image" || kind === "video" ? "media" : "voice";
}
