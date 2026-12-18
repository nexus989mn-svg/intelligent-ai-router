// Junta achados do mesmo tipo num item só, com a lista de locais (ex.: 45 tabelas → 1 item).
import { SEVERITY_ORDER, type Finding } from "./scan";

export interface FindingGroup {
  key: string;
  title: string;
  severity: Finding["severity"];
  source: Finding["source"];
  confirmed: boolean;
  verified?: boolean;
  tool?: string;
  fix: string;
  items: Finding[];
}

const TITLES: Record<string, (n: number) => string> = {
  "rls-missing": (n) => `${n} tabela(s) sem RLS`,
  "route-no-auth": (n) => `${n} rota(s) que alteram dados sem login`,
  "route-no-validation": (n) => `${n} rota(s) que recebem dados sem validação`,
  "auth-no-ratelimit": (n) => `${n} rota(s) de login sem limite de tentativas`,
  "webhook-unsigned": (n) => `${n} webhook(s) sem verificação de assinatura`,
  "upload-unchecked": (n) => `${n} upload(s) sem checar tipo e tamanho`,
  "admin-open": (n) => `${n} rota(s) de administração sem login`,
};

export function groupFindings(findings: Finding[]): FindingGroup[] {
  const map = new Map<string, FindingGroup>();
  for (const f of findings) {
    const key = `${f.source}|${f.rule ?? f.title}`;
    const g = map.get(key);
    if (g) {
      g.items.push(f);
      if (SEVERITY_ORDER.indexOf(f.severity) < SEVERITY_ORDER.indexOf(g.severity)) g.severity = f.severity;
      g.confirmed &&= f.confirmed;
    } else
      map.set(key, {
        key,
        title: f.title,
        severity: f.severity,
        source: f.source,
        confirmed: f.confirmed,
        verified: f.verified,
        tool: f.tool,
        fix: f.fix,
        items: [f],
      });
  }
  const out = [...map.values()].map((g) =>
    g.items.length > 1 ? { ...g, title: TITLES[g.items[0]!.rule ?? ""]?.(g.items.length) ?? `${g.title} (${g.items.length} lugares)` } : g,
  );
  return out.sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) || b.items.length - a.items.length);
}

/** Nota de 0 a 100 para o resumo (pesos por gravidade; itens a confirmar pesam metade). */
export function securityScore(findings: Finding[]) {
  const w = { critica: 25, alta: 10, media: 3, baixa: 1, info: 0 } as const;
  const groups = groupFindings(findings);
  let loss = 0;
  for (const g of groups) loss += w[g.severity] * (g.confirmed || g.verified ? 1 : 0.5) * Math.min(3, 1 + Math.log2(g.items.length));
  return Math.max(0, Math.round(100 - loss));
}
