// Varredura profunda (máquina do GitHub): junta no relatório o que foi CONFIRMADO de verdade.
//  - banco real: aplica as migrações num Postgres e pergunta quais tabelas estão sem RLS;
//  - site publicado: testa as rotas sem login (só leitura ou corpo vazio) e os arquivos expostos;
//  - ferramentas: gitleaks, semgrep, trivy, osv-scanner e, se pedido, o Strix (IA atacando).
// O que o teste derruba sai do relatório; o que ele confirma vira "confirmado".
import type { Finding } from "./scan";

export interface DeepResult {
  findings: Finding[];
  /** pedido pela API: o scanner da Nexus rodou na máquina do GitHub (achados, rotas, barreiras, IA) */
  scanner?: { findings: Finding[]; surface?: unknown[]; defenses?: unknown[]; files?: number; ai?: Finding[]; aiModel?: string | null };
  tools?: Record<string, string>;
  rls?: { checked: boolean; applied: number; failed: number; tables_without_rls: string[]; tables_with_rls: string[] };
  probe?: {
    url: string;
    open: { method: string; path: string; status: number }[];
    closed: { method: string; path: string; status: number }[];
  };
  strix?: { ran: boolean; summary?: string };
}

const routeKey = (evidence: string) => {
  const m = /^([A-Z,]+)\s+(\S+)/.exec(evidence);
  return m ? m[2]! : "";
};

export function mergeDeepResults(current: Finding[], res: DeepResult) {
  let findings = current.filter((f) => f.source !== "deep"); // nova varredura substitui a anterior
  if (res.scanner && !findings.length) findings = [...(res.scanner.findings ?? []), ...(res.scanner.ai ?? [])].slice(0, 1500);
  const rls = res.rls;
  if (rls?.checked && rls.applied > 0) {
    const withRls = new Set(rls.tables_with_rls.map((t) => t.toLowerCase()));
    const without = new Set(rls.tables_without_rls.map((t) => t.toLowerCase()));
    findings = findings
      .filter((f) => !(f.rule === "rls-missing" && withRls.has(tableOf(f))))
      .map((f) => (f.rule === "rls-missing" && without.has(tableOf(f)) ? { ...f, confirmed: true, tool: "postgres" } : f));
  }
  const probe = res.probe;
  if (probe) {
    const closed = new Set(probe.closed.map((r) => r.path));
    const open = new Set(probe.open.map((r) => r.path));
    const authRules = new Set(["route-no-auth", "admin-open"]);
    findings = findings
      .filter((f) => !(f.rule && authRules.has(f.rule) && closed.has(routeKey(f.evidence))))
      .map((f) => (f.rule && authRules.has(f.rule) && open.has(routeKey(f.evidence)) ? { ...f, confirmed: true, tool: "teste no site" } : f));
  }
  const seen = new Set(findings.map((f) => `${f.title}|${f.file}|${f.line}`));
  let n = 0;
  for (const f of (res.findings ?? []).slice(0, 400)) {
    const k = `${f.title}|${f.file}|${f.line}`;
    if (seen.has(k)) continue;
    seen.add(k);
    findings.push({ ...f, id: `d${++n}`, source: "deep", confirmed: f.confirmed !== false });
  }
  return {
    extra: res.scanner
      ? { surface: res.scanner.surface ?? [], defenses: res.scanner.defenses ?? [], files: res.scanner.files ?? 0, aiModel: res.scanner.aiModel ?? null }
      : {},
    findings: findings.map((f, i) => ({ ...f, id: f.id || `f${i + 1}` })),
    deep: {
      status: "pronto",
      at: new Date().toISOString(),
      tools: res.tools ?? {},
      rls: rls ?? null,
      probe: probe ? { url: probe.url, open: probe.open.length, closed: probe.closed.length } : null,
      strix: res.strix ?? null,
    },
  };
}

function tableOf(f: Finding) {
  return (/Tabela\s+([a-z0-9_]+)/i.exec(f.title)?.[1] ?? "").toLowerCase();
}
