// Nexus — identificação do chamador da API pública (aditivo, sem alterar lógica existente).
// n8n  -> fila principal (Gateway)
// Bolt DLY / projetos e geração de código -> Project Queue (Smart Routing)

export type CallerKind = "n8n" | "bolt" | "unknown";

const BOLT_UA = /\bbolt(\.?d[il]y|-?diy)?\b/i;
const N8N_UA = /\bn8n\b/i;

/** Identifica quem está chamando a API a partir de headers e do corpo da requisição. */
export function detectCaller(request: Request, body: any): CallerKind {
  const explicit = (request.headers.get("x-nexus-client") || body?.nexus_client || "")
    .toString()
    .toLowerCase();
  if (explicit.includes("bolt")) return "bolt";
  if (explicit.includes("n8n")) return "n8n";

  const ua = request.headers.get("user-agent") || "";
  const ref = `${request.headers.get("referer") || ""} ${request.headers.get("origin") || ""} ${request.headers.get("x-title") || ""}`;
  if (BOLT_UA.test(ua) || BOLT_UA.test(ref)) return "bolt";
  if (N8N_UA.test(ua) || N8N_UA.test(ref)) return "n8n";

  const model = String(body?.model ?? "").toLowerCase();
  if (model === "nexus-code" || model.startsWith("nexus-code")) return "bolt";

  return "unknown";
}

const PROJECT_HINTS = [
  /\bcri[ae]r? (um|uma|o|a)? ?(projeto|app|aplicativo|site|sistema|api)\b/i,
  /\bgere? (o )?c[óo]digo\b/i,
  /\bimplement[ae]\b/i,
  /\brefator[ae]\b/i,
  /\bfull ?stack\b/i,
  /\bestrutura de pastas\b/i,
  /\bboilerplate\b/i,
  /\bscaffold\b/i,
  /```/,
];

function textOf(messages: any[]): string {
  return messages
    .map((m) =>
      typeof m?.content === "string"
        ? m.content
        : Array.isArray(m?.content)
          ? m.content.map((c: any) => c?.text ?? "").join("\n")
          : "",
    )
    .join("\n");
}

/** Modelos virtuais de mídia → Media Queue / Voice Queue. */
export type MediaVirtualKind = "image" | "video" | "tts" | "voice_clone";

export function detectMediaModel(model: unknown): MediaVirtualKind | null {
  const m = String(model ?? "").toLowerCase();
  if (!m.startsWith("nexus-")) return null;
  if (m.startsWith("nexus-image")) return "image";
  if (m.startsWith("nexus-video")) return "video";
  if (m.startsWith("nexus-voice-clone") || m.startsWith("nexus-clone")) return "voice_clone";
  if (m.startsWith("nexus-voice") || m.startsWith("nexus-tts") || m.startsWith("nexus-audio"))
    return "tts";
  return null;
}

/**
 * Decide se a requisição deve rodar na Project Queue (Smart Routing).
 * Bolt DLY sempre vai para a Project Queue. Chamadas do n8n permanecem na fila principal,
 * exceto quando explicitamente pedirem o modelo virtual `nexus-code`.
 */
export function routeDecision(
  request: Request,
  body: any,
): { caller: CallerKind; useProjectQueue: boolean; reason: string } {
  const caller = detectCaller(request, body);
  const model = String(body?.model ?? "").toLowerCase();

  if (model === "nexus-code" || model.startsWith("nexus-code")) {
    return { caller, useProjectQueue: true, reason: "modelo nexus-code" };
  }
  if (caller === "bolt") {
    return { caller, useProjectQueue: true, reason: "cliente Bolt DLY" };
  }
  if (caller === "n8n") {
    return { caller, useProjectQueue: false, reason: "cliente n8n → fila principal" };
  }

  // Chamador desconhecido: usa heurística de projeto/código grande.
  const text = textOf(Array.isArray(body?.messages) ? body.messages : []);
  const big = text.length > 1500;
  const project = PROJECT_HINTS.some((r) => r.test(text));
  if (project && big) {
    return { caller, useProjectQueue: true, reason: "projeto/código extenso detectado" };
  }
  return { caller, useProjectQueue: false, reason: "fila principal (padrão)" };
}
