// Painel de recursos: o que funciona, o que travou e por quê, por área (Texto, Áudio, Imagem,
// Vídeo, 3D). Funções puras: recebem o histórico de chamadas e devolvem o estado em português.

export type Area = "texto" | "audio" | "imagem" | "video" | "3d";
export type ResStatus = "ok" | "travado" | "sem_uso" | "bloqueado";

export type Usage = {
  ok: number;
  fail: number;
  lastTs: string | null;
  lastOk: boolean | null;
  lastError: string | null;
};

export type Diagnosis = { reason: string; action: string };

/** Traduz o último erro em motivo + o que fazer. */
export function diagnose(error: string | null, provider: string): Diagnosis | null {
  const e = String(error ?? "");
  if (!e) return null;
  const wait = e.match(/Try again in (\d+):(\d{2})/);
  const when = wait ? ` (volta em ${+wait[1]!}h${wait[2]})` : "";
  if (/larger than the maximum allowed/i.test(e))
    return {
      reason: "Pede mais tempo de GPU do que o plano grátis do Hugging Face permite",
      action: "A Nexus pula esse motor sozinha. No 3D, use “Textura pela foto (sem GPU)”.",
    };
  if (/ZeroGPU quota|ZeroGPU runs limit/i.test(e))
    return {
      reason: `Cota de GPU grátis do dia esgotada${when}`,
      action: "Espere a cota voltar. A fila tenta os outros motores enquanto isso.",
    };
  if (/paid balance|needs \$|top.?up|balance must cover|Complete a Quest/i.test(e))
    return {
      reason: "O provedor passou a cobrar saldo para esse modelo",
      action: "Fica de fora da fila grátis. Use outro modelo da mesma área.",
    };
  if (/Invalid model|not found|MODEL_NOT_FOUND|404/i.test(e))
    return {
      reason: "O modelo saiu do ar ou mudou de nome",
      action: "Toque em “Atualizar modelos” na aba Modelos para buscar a lista nova.",
    };
  if (/Authentication error|Unauthorized|401|Invalid JWT|invalid api key|chave recusada/i.test(e))
    return {
      reason: "Chave/token recusado pelo provedor",
      action:
        provider === "cloudflare"
          ? "Gere um token novo em dash.cloudflare.com → My Profile → API Tokens → modelo “Workers AI” e confira o Account ID."
          : "Gere uma chave nova no site do provedor e troque o segredo no Lovable.",
    };
  if (/429|quota|rate.?limit|exceeded/i.test(e))
    return {
      reason: "Limite grátis atingido por enquanto",
      action: "Volta sozinho quando o limite renovar. A fila usa outro provedor.",
    };
  if (/Payment required|payment_required|billing|no_credit|sem cr[eé]dito/i.test(e))
    return {
      reason: "O provedor pede pagamento/crédito",
      action: "Fica de fora da fila grátis.",
    };
  if (/524|timeout|abort|unavailable|5\d\d/i.test(e))
    return { reason: "Servidor do motor fora do ar ou lento", action: "Tenta de novo mais tarde." };
  return { reason: e.slice(0, 140), action: "Veja os detalhes na tela Logs." };
}

/** Provedores que custam dinheiro: aparecem, mas nunca entram na fila. */
export const PAID_PROVIDERS = new Set(["deepinfra", "fireworks", "novita", "lovable-ai"]);

export function statusOf(
  u: Usage | undefined,
  opts: { paid?: boolean; enabled?: boolean; hasKey?: boolean },
): ResStatus {
  if (opts.paid) return "bloqueado";
  if (opts.enabled === false || opts.hasKey === false) return "bloqueado";
  if (!u || (!u.ok && !u.fail)) return "sem_uso";
  return u.lastOk ? "ok" : "travado";
}

export const AREA_OF_KIND: Record<string, Area> = {
  image: "imagem",
  video: "video",
  tts: "audio",
  voice_clone: "audio",
};

export const AREA_LABEL: Record<Area, string> = {
  texto: "Texto (IAs chinesas)",
  audio: "Áudio e voz",
  imagem: "Imagem",
  video: "Vídeo",
  "3d": "3D",
};

/** Agrupa linhas de log em uso por chave `provider|model` (a mais recente primeiro). */
export function usageByKey(
  rows: {
    provider_slug: string | null;
    model: string | null;
    success: boolean;
    ts: string;
    error: string | null;
  }[],
  key: (r: { provider_slug: string | null; model: string | null }) => string,
) {
  const out = new Map<string, Usage>();
  const sorted = [...rows].sort((a, b) => (a.ts < b.ts ? 1 : -1));
  for (const r of sorted) {
    const k = key(r);
    const u = out.get(k) ?? { ok: 0, fail: 0, lastTs: null, lastOk: null, lastError: null };
    if (u.lastTs == null) {
      u.lastTs = r.ts;
      u.lastOk = r.success;
    }
    if (r.success) u.ok++;
    else {
      u.fail++;
      if (u.lastError == null) u.lastError = r.error;
    }
    out.set(k, u);
  }
  return out;
}
