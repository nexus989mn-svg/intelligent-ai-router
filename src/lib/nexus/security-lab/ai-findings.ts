// Lê a resposta da IA do Security Lab. Achado em arquivo que não foi enviado é descartado.
import type { Finding, Severity } from "./scan";

export function parseAiFindings(text: string, known: Set<string>): Finding[] {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return [];
  let j: any;
  try {
    j = JSON.parse(m[0]);
  } catch {
    return [];
  }
  const sev = new Set(["critica", "alta", "media", "baixa"]);
  const out: Finding[] = [];
  let n = 0;
  for (const f of Array.isArray(j?.findings) ? j.findings : []) {
    const file = String(f?.file ?? "");
    if (!known.has(file)) continue; // achado em arquivo que não foi enviado = inventado
    out.push({
      id: `a${++n}`,
      severity: (sev.has(f?.severity) ? f.severity : "baixa") as Severity,
      category: "codigo",
      title: String(f?.title ?? "").slice(0, 160) || "Possível falha",
      file,
      line: Number.isFinite(Number(f?.line)) ? Number(f.line) : null,
      evidence: String(f?.evidence ?? "").slice(0, 240),
      fix: String(f?.fix ?? "").slice(0, 400),
      source: "ia",
      confirmed: false,
    });
    if (out.length >= 30) break;
  }
  return out;
}

/** Resultado da segunda IA: fica só o que ela confirmou. Sem resposta dela, nada passa de "baixa". */
export function applyVerdicts(findings: Finding[], text: string): Finding[] {
  const m = text.match(/\{[\s\S]*\}/);
  let verdicts: any[] | null = null;
  try {
    verdicts = m ? JSON.parse(m[0])?.verdicts : null;
  } catch {
    verdicts = null;
  }
  const sev = new Set(["critica", "alta", "media", "baixa"]);
  if (!Array.isArray(verdicts))
    return findings.map((f) => ({ ...f, severity: "baixa" as Severity, title: `${f.title} (a confirmar)` }));
  const byId = new Map(verdicts.map((v) => [String(v?.id), v]));
  return findings
    .filter((f) => byId.get(f.id)?.real === true)
    .map((f) => {
      const v = byId.get(f.id);
      return { ...f, verified: true, severity: (sev.has(v?.severity) ? v.severity : f.severity) as Severity };
    });
}
