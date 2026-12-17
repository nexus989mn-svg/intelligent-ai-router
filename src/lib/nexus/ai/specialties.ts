// Especialidades da Nexus: para cada tipo de tarefa o admin escolhe provedor + modelo
// (e até duas alternativas). Sem escolha, tudo continua como antes: a fila normal decide.

export type Capability =
  | "chat"
  | "code"
  | "reasoning"
  | "vision"
  | "tools"
  | "image_gen"
  | "video_gen"
  | "tts"
  | "stt"
  | "voice_clone"
  | "embeddings"
  | "web";

export const CAPABILITY_LABEL: Record<Capability, string> = {
  chat: "Conversa",
  code: "Programação",
  reasoning: "Raciocínio",
  vision: "Analisa imagens",
  tools: "Usa ferramentas",
  image_gen: "Gera imagens",
  video_gen: "Gera vídeo",
  tts: "Texto → voz",
  stt: "Transcrição",
  voice_clone: "Clona voz",
  embeddings: "Embeddings",
  web: "Pesquisa web",
};

export type SpecialtyId =
  | "chat"
  | "code"
  | "reasoning"
  | "vision"
  | "research"
  | "security"
  | "image"
  | "video"
  | "tts"
  | "stt"
  | "voice_clone";

export interface Specialty {
  id: SpecialtyId;
  label: string;
  hint: string;
  /** capacidade que o modelo precisa ter */
  needs: Capability;
  /** "texto" usa o catálogo de modelos (gateway); "midia" usa o catálogo de mídia */
  source: "texto" | "midia";
  /** onde a escolha é aplicada hoje */
  appliesTo: string;
}

export const SPECIALTIES: Specialty[] = [
  {
    id: "chat",
    label: "Conversa",
    hint: "Respostas do dia a dia",
    needs: "chat",
    source: "texto",
    appliesTo: "Chat da Nexus",
  },
  {
    id: "code",
    label: "Programação",
    hint: "Código, bugs, refatoração, testes",
    needs: "code",
    source: "texto",
    appliesTo: "Chat (pedidos de código) e Smart Routing / Executor",
  },
  {
    id: "reasoning",
    label: "Raciocínio",
    hint: "Análise, planejamento, contas",
    needs: "reasoning",
    source: "texto",
    appliesTo: "Chat (pedidos de análise e planejamento)",
  },
  {
    id: "vision",
    label: "Visão",
    hint: "Ler fotos, prints e documentos",
    needs: "vision",
    source: "texto",
    appliesTo: "Chat com imagem anexada",
  },
  {
    id: "research",
    label: "Pesquisa",
    hint: "Resumir o que veio da web",
    needs: "chat",
    source: "texto",
    appliesTo: "Chat com pesquisa na web",
  },
  {
    id: "security",
    label: "Segurança",
    hint: "Auditoria de código do Security Lab",
    needs: "code",
    source: "texto",
    appliesTo: "Security Lab",
  },
  {
    id: "image",
    label: "Imagem",
    hint: "Gerar imagens",
    needs: "image_gen",
    source: "midia",
    appliesTo: "Imagem & Vídeo, chat (criar imagem)",
  },
  {
    id: "video",
    label: "Vídeo",
    hint: "Gerar vídeos",
    needs: "video_gen",
    source: "midia",
    appliesTo: "Imagem & Vídeo, chat (criar vídeo)",
  },
  {
    id: "tts",
    label: "Narração",
    hint: "Texto → voz sem clonagem",
    needs: "tts",
    source: "midia",
    appliesTo: "Voz (TTS), chat (narrar)",
  },
  {
    id: "stt",
    label: "Transcrição",
    hint: "Áudio → texto (agentes da voz)",
    needs: "stt",
    source: "texto",
    appliesTo: "Agentes de idioma e revisor da voz clonada",
  },
  {
    id: "voice_clone",
    label: "Clonagem de voz",
    hint: "Falar com a voz da amostra",
    needs: "voice_clone",
    source: "midia",
    appliesTo: "Voz (voz clonada)",
  },
];

export interface RouteTarget {
  provider_slug: string;
  model_id: string;
}

export interface SpecialtyRoute extends RouteTarget {
  specialty: SpecialtyId;
  fallbacks: RouteTarget[];
  enabled: boolean;
}

/** Ordem de tentativa de uma especialidade: principal + alternativas, sem repetir. */
export function routeTargets(route: SpecialtyRoute | null | undefined): RouteTarget[] {
  if (!route || !route.enabled || !route.provider_slug || !route.model_id) return [];
  const out: RouteTarget[] = [];
  const seen = new Set<string>();
  for (const t of [route, ...(route.fallbacks ?? [])]) {
    if (!t?.provider_slug || !t?.model_id) continue;
    const k = `${t.provider_slug}:${t.model_id}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ provider_slug: t.provider_slug, model_id: t.model_id });
    if (out.length >= 3) break;
  }
  return out;
}

const CODE_RE =
  /\b(c[oó]digo|programa(r|ção)|fun[cç][aã]o|bug|erro no|stack ?trace|typescript|javascript|python|react|node|sql|api|refator|deploy|componente|script|regex|html|css|tailwind|supabase|n8n|json)\b/i;
const REASONING_RE =
  /\b(analis(e|ar)|planej|estrat[eé]gia|compar(e|ar)|calcul|passo a passo|por que|vale a pena|decis[aã]o|pr[oó]s e contras|matem[aá]tica|l[oó]gica)\b/i;

/** Escolhe a especialidade de uma mensagem do chat (sem gastar nenhuma chamada). */
export function specialtyForChat(input: {
  message: string;
  hasImage?: boolean;
  tool?: string | null;
}): SpecialtyId {
  if (input.hasImage) return "vision";
  if (input.tool === "web") return "research";
  if (CODE_RE.test(input.message) || /```/.test(input.message)) return "code";
  if (REASONING_RE.test(input.message)) return "reasoning";
  return "chat";
}
