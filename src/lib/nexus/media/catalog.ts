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

// Família de GPU grátis: notebooks em plataformas tipo Kaggle (Kaggle, Colab, Lightning,
// Saturn, Paperspace...). Todas "sob demanda" e SEM chave — só precisam da URL do túnel
// no base_url (avisada sozinha pelo notebook). A Nexus usa QUALQUER uma que estiver no ar
// (fila com failover). kaggle/kaggle-hd são as 2 contas do Kaggle; as demais rodam o
// notebook "tudo-em-um" (stack completa: imagem + voz CosyVoice + voz XTTS + vídeo).
export const GPU_PLATFORMS_FULL = ["colab", "lightning", "saturn", "paperspace"] as const;
export const GPU_PROVIDERS = new Set<string>([
  "kaggle",
  "kaggle-hd",
  ...GPU_PLATFORMS_FULL,
]);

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
    notes:
      "Aceita até 16 imagens de referência; renderiza tipografia. Requer a chave do Pollinations.",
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
    notes: "Ilimitado, não precisa de chave de API.",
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
    model: "@cf/black-forest-labs/flux-2-klein-4b",
    label: "FLUX.2 klein 4B (Workers AI)",
    quality: 0.82,
    speed: 0.85,
    free: true,
    notes: "Cota grátis diária da Cloudflare (Neurons). Rápido, boa qualidade.",
  },
  {
    provider: "cloudflare",
    kind: "image",
    model: "@cf/black-forest-labs/flux-2-klein-9b",
    label: "FLUX.2 klein 9B (Workers AI)",
    quality: 0.86,
    speed: 0.7,
    free: true,
    notes: "Cota grátis diária da Cloudflare (Neurons). Mais detalhe que o 4B.",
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
    notes: "Reserva sem chave, ideal para textos curtos e avisos.",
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
    notes: "Clonagem de voz. Precisa de 1 amostra de voz.",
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
  // ---------------- KAGGLE (sua GPU grátis; URL cadastrada na aba Provedores) ----------------
  // Provedor "kaggle": roda na sua GPU do Kaggle via túnel. Sem chave — só precisa do
  // base_url (a URL do túnel) na aba Provedores. Modelos escolhidos pelo campo "model".
  {
    provider: "kaggle",
    kind: "image",
    model: "flux",
    label: "FLUX.1-schnell (Kaggle — sua GPU)",
    quality: 0.95,
    speed: 0.4,
    free: true,
    keyless: true,
    notes: "Qualidade alta na sua GPU do Kaggle. Mais lento (offload na T4).",
  },
  {
    provider: "kaggle",
    kind: "image",
    model: "real",
    label: "RealVisXL (Kaggle — sua GPU, fotorrealista)",
    quality: 0.9,
    speed: 0.6,
    free: true,
    keyless: true,
  },
  {
    provider: "kaggle",
    kind: "image",
    model: "sdxl",
    label: "SDXL (Kaggle — sua GPU, rápido)",
    quality: 0.86,
    speed: 0.7,
    free: true,
    keyless: true,
  },
  {
    provider: "kaggle",
    kind: "voice_clone",
    model: "cosyvoice",
    label: "CosyVoice2 (Kaggle — clone idêntico zero-shot)",
    quality: 0.9,
    speed: 0.6,
    free: true,
    keyless: true,
    notes: "Clonagem de voz na sua GPU do Kaggle. Precisa de 1 amostra de voz.",
  },

  // ---------------- KAGGLE-HD (notebook 2: voz XTTS em PT + vídeo; outra conta/GPU) ----------------
  {
    provider: "kaggle-hd",
    kind: "voice_clone",
    model: "xtts",
    label: "XTTS-v2 (Kaggle HD — voz PT idêntica)",
    quality: 0.92,
    speed: 0.6,
    free: true,
    keyless: true,
    notes: "Clonagem de voz em português na sua 2ª GPU do Kaggle. Precisa de 1 amostra.",
  },
  {
    provider: "kaggle-hd",
    kind: "video",
    model: "ltx",
    label: "LTX-Video (Kaggle HD — rápido)",
    quality: 0.8,
    speed: 0.5,
    free: true,
    keyless: true,
    notes: "Clipe curto na sua GPU do Kaggle. Lento; qualidade média.",
  },
  {
    provider: "kaggle-hd",
    kind: "video",
    model: "cog",
    label: "CogVideoX-2B (Kaggle HD — mais caprichado)",
    quality: 0.84,
    speed: 0.35,
    free: true,
    keyless: true,
    notes: "Vídeo melhor, porém mais lento na T4.",
  },

  // ---------------- PUTER (conta conectada na aba "Time do Puter"; gasta a cota mensal grátis) ----------------
  {
    provider: "puter",
    kind: "image",
    model: "auto",
    label: "Imagem pelo Puter (GPT Image / Gemini)",
    quality: 0.95,
    speed: 0.55,
    free: true,
    notes: "Usa a cota mensal do Puter. Sem referências visuais.",
  },
  {
    provider: "puter",
    kind: "video",
    model: "auto",
    label: "Vídeo pelo Puter",
    quality: 0.9,
    speed: 0.2,
    free: true,
    notes: "Usa a cota mensal do Puter (vídeo gasta bastante).",
  },
  {
    provider: "puter",
    kind: "tts",
    model: "auto",
    label: "Narração pelo Puter",
    quality: 0.85,
    speed: 0.8,
    free: true,
    notes: "Usa a cota mensal do Puter.",
  },
];

// Plataformas de GPU grátis (além das 2 contas Kaggle) rodam o notebook "tudo-em-um":
// cada uma oferece a STACK COMPLETA (imagem + voz CosyVoice + voz XTTS + vídeo). Geramos
// as mesmas entradas do Kaggle para cada plataforma, para entrarem na fila com failover.
for (const slug of GPU_PLATFORMS_FULL) {
  const P = slug.charAt(0).toUpperCase() + slug.slice(1);
  MEDIA_MODELS.push(
    { provider: slug, kind: "image", model: "flux", label: `FLUX.1-schnell (${P} — GPU grátis)`, quality: 0.95, speed: 0.4, free: true, keyless: true },
    { provider: slug, kind: "image", model: "real", label: `RealVisXL (${P} — fotorrealista)`, quality: 0.9, speed: 0.6, free: true, keyless: true },
    { provider: slug, kind: "image", model: "sdxl", label: `SDXL (${P} — rápido)`, quality: 0.86, speed: 0.7, free: true, keyless: true },
    { provider: slug, kind: "voice_clone", model: "cosyvoice", label: `CosyVoice2 (${P} — clone zero-shot)`, quality: 0.9, speed: 0.6, free: true, keyless: true },
    { provider: slug, kind: "voice_clone", model: "xtts", label: `XTTS-v2 (${P} — voz PT)`, quality: 0.92, speed: 0.6, free: true, keyless: true },
    { provider: slug, kind: "video", model: "ltx", label: `LTX-Video (${P} — rápido)`, quality: 0.8, speed: 0.5, free: true, keyless: true },
    { provider: slug, kind: "video", model: "cog", label: `CogVideoX-2B (${P})`, quality: 0.84, speed: 0.35, free: true, keyless: true },
  );
}

export function modelsFor(kind: MediaKind): MediaModel[] {
  return MEDIA_MODELS.filter((m) => m.kind === kind);
}

/** Fila 3 = mídia visual (imagem + vídeo). Fila de voz = tts + clone. */
export function queueOf(kind: MediaKind): "media" | "voice" {
  return kind === "image" || kind === "video" ? "media" : "voice";
}
