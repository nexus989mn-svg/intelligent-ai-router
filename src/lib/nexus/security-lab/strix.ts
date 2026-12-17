// Regras do pentest com Strix (puro e testável).
// O Strix roda num computador/servidor do admin com Docker (runner). A Nexus só organiza a fila.

/**
 * Bloqueia alvos que claramente não são do admin ou são infraestrutura de terceiros.
 * A responsabilidade final é do admin (ele confirma que o alvo é dele e autoriza o teste).
 */
export function strixTargetProblem(target: string): string | null {
  const t = target.trim();
  let url: URL | null = null;
  try {
    url = new URL(t);
  } catch {
    return "Informe um link completo (https://github.com/dono/repo ou https://seu-app.com).";
  }
  if (!/^https?:$/.test(url.protocol)) return "Use um link http(s).";
  const host = url.hostname.toLowerCase();
  if (host === "github.com") {
    if (!/^\/[\w.-]+\/[\w.-]+\/?/.test(url.pathname)) return "Link do GitHub incompleto.";
    return null;
  }
  const blocked = [
    /(^|\.)google\.com$/,
    /(^|\.)facebook\.com$/,
    /(^|\.)instagram\.com$/,
    /(^|\.)whatsapp\.com$/,
    /(^|\.)gov(\.[a-z]{2})?$/,
    /(^|\.)gov\.br$/,
    /(^|\.)mil(\.[a-z]{2})?$/,
    /(^|\.)bank|banco/,
    /(^|\.)supabase\.co$/,
    /(^|\.)cloudflare\.com$/,
    /(^|\.)lovable\.dev$/,
    /(^|\.)vercel\.com$/,
    /(^|\.)amazonaws\.com$/,
  ];
  if (blocked.some((re) => re.test(host)))
    return "Esse domínio é de terceiros. O Security Lab só testa projetos e apps seus.";
  if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host))
    return "Endereço interno: rode o Strix direto na máquina onde o app está.";
  return null;
}

export const STRIX_RUNNER_STATES = ["na_fila", "rodando", "concluido", "falhou"] as const;
export type StrixState = (typeof STRIX_RUNNER_STATES)[number];
