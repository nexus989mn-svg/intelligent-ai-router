// Relatório de auditoria em PDF (para anexar ao contrato). Sem biblioteca: PDF simples, fonte Helvetica.
import { SEVERITY_LABEL, SEVERITY_ORDER, summarize, type Finding } from "./scan";
import { groupFindings, securityScore } from "./group";

const W = 595.28;
const H = 841.89;
const M = 48;

type Rgb = [number, number, number];
const SEV_RGB: Record<string, Rgb> = {
  critica: [0.75, 0.1, 0.12],
  alta: [0.85, 0.4, 0.05],
  media: [0.75, 0.55, 0.0],
  baixa: [0.15, 0.4, 0.75],
  info: [0.45, 0.45, 0.45],
};

/** Texto só com caracteres da fonte padrão (WinAnsi): acentos ficam, emoji e símbolos raros saem. */
export function pdfSafe(s: string) {
  return String(s ?? "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[\u2192\u2190]/g, "->")
    .replace(/[\t\r]/g, " ")
    .replace(/[^\n\x20-\x7E\u00A0-\u00FF]/g, "");
}

function esc(s: string) {
  let out = "";
  for (const ch of pdfSafe(s)) {
    const c = ch.charCodeAt(0);
    if (ch === "(" || ch === ")" || ch === "\\") out += "\\" + ch;
    else if (c > 126) out += "\\" + c.toString(8).padStart(3, "0");
    else out += ch;
  }
  return out;
}

// largura aproximada da Helvetica (em milésimos do tamanho)
const NARROW = /[iljtfI.,;:'|!\s]/;
const WIDE = /[mwMW@]/;
function textWidth(s: string, size: number, bold = false) {
  let w = 0;
  for (const ch of s) w += NARROW.test(ch) ? 280 : WIDE.test(ch) ? 830 : /[A-Z0-9]/.test(ch) ? 640 : 540;
  return (w / 1000) * size * (bold ? 1.06 : 1);
}

function wrap(text: string, size: number, max: number, bold = false) {
  const lines: string[] = [];
  for (const para of pdfSafe(text).split("\n")) {
    let cur = "";
    for (const word of para.split(/\s+/)) {
      if (!word) continue;
      let w = word;
      while (textWidth(w, size, bold) > max) {
        // palavra gigante (caminho de arquivo): quebra no meio
        let cut = w.length - 1;
        while (cut > 1 && textWidth(w.slice(0, cut), size, bold) > max) cut--;
        if (cur) lines.push(cur), (cur = "");
        lines.push(w.slice(0, cut));
        w = w.slice(cut);
      }
      const next = cur ? `${cur} ${w}` : w;
      if (textWidth(next, size, bold) > max) lines.push(cur), (cur = w);
      else cur = next;
    }
    lines.push(cur);
  }
  return lines;
}

export class Doc {
  pages: string[] = [];
  ops: string[] = [];
  y = H - M;
  constructor(private footer: string) {
    this.newPage();
  }
  newPage() {
    if (this.ops.length) this.pages.push(this.ops.join("\n"));
    this.ops = [];
    this.y = H - M;
    const n = this.pages.length + 1;
    this.text(this.footer, M, 26, 7.5, false, [0.45, 0.45, 0.45]);
    this.text(`Página ${n}`, W - M - 40, 26, 7.5, false, [0.45, 0.45, 0.45]);
  }
  ensure(h: number) {
    if (this.y - h < M + 10) this.newPage();
  }
  text(s: string, x: number, y: number, size: number, bold = false, rgb: Rgb = [0.1, 0.1, 0.12]) {
    this.ops.push(`BT ${rgb.join(" ")} rg /${bold ? "F2" : "F1"} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${esc(s)}) Tj ET`);
  }
  rect(x: number, y: number, w: number, h: number, rgb: Rgb) {
    this.ops.push(`${rgb.join(" ")} rg ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  }
  /** Desenha traços (assinatura com o dedo): pontos 0..1 dentro de uma caixa. */
  strokes(list: [number, number][][], x: number, y: number, w: number, h: number) {
    for (const st of list) {
      if (st.length < 2) continue;
      const pts = st.map(([px, py]) => `${(x + px * w).toFixed(1)} ${(y + h - py * h).toFixed(1)}`);
      this.ops.push(`0.1 0.1 0.35 RG 1.2 w 1 J 1 j ${pts[0]} m ${pts.slice(1).map((p) => `${p} l`).join(" ")} S`);
    }
  }
  line(y: number) {
    this.ops.push(`0.8 0.8 0.82 RG 0.6 w ${M} ${y.toFixed(2)} m ${W - M} ${y.toFixed(2)} l S`);
  }
  para(s: string, size = 9.5, opts: { bold?: boolean; rgb?: Rgb; indent?: number; gap?: number } = {}) {
    const x = M + (opts.indent ?? 0);
    const lh = size * 1.35;
    for (const l of wrap(s, size, W - M - x, opts.bold)) {
      this.ensure(lh);
      this.y -= lh;
      this.text(l, x, this.y, size, opts.bold, opts.rgb);
    }
    this.y -= opts.gap ?? 4;
  }
  heading(s: string) {
    this.ensure(40);
    this.y -= 14;
    this.para(s, 13, { bold: true, gap: 2 });
    this.line(this.y);
    this.y -= 6;
  }
  build() {
    this.pages.push(this.ops.join("\n"));
    const objs: string[] = [];
    const add = (s: string) => objs.push(s) && objs.length;
    const catalog = add("");
    const pagesObj = add("");
    const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    const f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    const kids: number[] = [];
    for (const content of this.pages) {
      const bytes = new TextEncoder().encode(content).length;
      const c = add(`<< /Length ${bytes} >>\nstream\n${content}\nendstream`);
      kids.push(
        add(
          `<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`,
        ),
      );
    }
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
    objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
    const enc = (s: string) => new TextEncoder().encode(s).length;
    let pos = 0;
    const offsets: number[] = [];
    const parts: string[] = [];
    const push = (s: string) => {
      parts.push(s);
      pos += enc(s);
    };
    // cabeçalho em latin1 cru
    const head = "%PDF-1.4\n%\u00E2\u00E3\u00CF\u00D3\n";
    const headBytes = new Uint8Array([...head].map((c) => c.charCodeAt(0)));
    pos = headBytes.length;
    objs.forEach((o, i) => {
      offsets.push(pos);
      push(`${i + 1} 0 obj\n${o}\nendobj\n`);
    });
    const xref = pos;
    push(
      `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
    );
    const body = new TextEncoder().encode(parts.join(""));
    const all = new Uint8Array(headBytes.length + body.length);
    all.set(headBytes, 0);
    all.set(body, headBytes.length);
    return all;
  }
}

export interface PdfInput {
  target: string;
  client?: string | null;
  createdAt: string;
  sha256?: string | null;
  files?: number;
  deps?: number;
  aiModel?: string | null;
  findings: Finding[];
  surface?: { methods: string[]; path: string; file: string; auth: boolean; validation: boolean; rateLimit: boolean; kind: string }[];
  defenses?: { label: string; ok: boolean | null; how: string }[];
  deep?: any;
}

export function buildAuditPdf(a: PdfInput): Uint8Array {
  const date = new Date(a.createdAt).toLocaleString("pt-BR");
  const doc = new Doc(`Relatório de segurança - ${a.target} - ${date}`);
  const findings = a.findings ?? [];
  const groups = groupFindings(findings);
  const sum = summarize(findings);
  const score = securityScore(findings);

  // capa
  doc.rect(0, H - 150, W, 150, [0.07, 0.08, 0.12]);
  doc.text("RELATÓRIO DE AUDITORIA DE SEGURANÇA", M, H - 70, 17, true, [1, 1, 1]);
  doc.text(pdfSafe(a.target).slice(0, 80), M, H - 95, 11, false, [0.85, 0.87, 0.95]);
  doc.text(`Emitido em ${date}`, M, H - 115, 9, false, [0.7, 0.72, 0.8]);
  doc.y = H - 175;
  if (a.client) doc.para(`Cliente: ${a.client}`, 10.5, { bold: true });
  doc.para(`Projeto auditado: ${a.target}`, 10);
  if (a.sha256) doc.para(`Impressão digital do arquivo (SHA-256): ${a.sha256}`, 8.5, { rgb: [0.35, 0.35, 0.4] });
  doc.para(
    `Arquivos de código analisados: ${a.files ?? "-"} | Dependências verificadas: ${a.deps ?? 0}${a.aiModel ? ` | Revisão por IA: ${a.aiModel}` : ""}`,
    9,
  );

  doc.heading("1. Resumo");
  doc.ensure(60);
  doc.rect(M, doc.y - 52, 110, 52, score >= 80 ? [0.12, 0.55, 0.3] : score >= 50 ? [0.8, 0.55, 0.05] : [0.75, 0.12, 0.12]);
  doc.text(`${score}`, M + 18, doc.y - 38, 26, true, [1, 1, 1]);
  doc.text("de 100", M + 66, doc.y - 36, 9, false, [1, 1, 1]);
  let x = M + 130;
  for (const s of SEVERITY_ORDER) {
    const n = (sum as any)[s] ?? findings.filter((f) => f.severity === s).length;
    doc.rect(x, doc.y - 52, 66, 52, [0.95, 0.95, 0.96]);
    doc.text(`${n}`, x + 10, doc.y - 28, 16, true, SEV_RGB[s]);
    doc.text(SEVERITY_LABEL[s], x + 10, doc.y - 44, 8, false, [0.3, 0.3, 0.35]);
    x += 72;
  }
  doc.y -= 64;
  doc.para(
    `${findings.length} ocorrência(s) agrupadas em ${groups.length} problema(s). Itens "confirmados" foram comprovados pelo próprio arquivo, por base de vulnerabilidades ou por teste real; itens "a confirmar" são indícios que precisam de verificação manual.`,
    9,
  );

  doc.heading("2. Problemas encontrados e como corrigir");
  if (!groups.length) doc.para("Nenhum problema encontrado pelas ferramentas utilizadas.", 10);
  groups.forEach((g, i) => {
    doc.ensure(70);
    doc.y -= 6;
    doc.rect(M, doc.y - 14, 4, 14, SEV_RGB[g.severity]);
    doc.para(`${i + 1}. [${SEVERITY_LABEL[g.severity]}] ${g.title}`, 10.5, { bold: true, indent: 10, gap: 1 });
    const how = g.confirmed || g.verified ? "confirmado" : "a confirmar";
    doc.para(`Origem: ${g.tool ?? g.source} - ${how}`, 8, { indent: 10, rgb: [0.4, 0.4, 0.45], gap: 2 });
    doc.para(`Como corrigir: ${g.fix}`, 9, { indent: 10, gap: 2 });
    doc.para(`Onde (${g.items.length}):`, 8.5, { indent: 10, bold: true, gap: 1 });
    for (const f of g.items.slice(0, 60))
      doc.para(`- ${f.file}${f.line ? `:${f.line}` : ""}${f.evidence ? `  ${f.evidence.replace(/\s+/g, " ").slice(0, 110)}` : ""}`, 7.8, {
        indent: 18,
        rgb: [0.3, 0.3, 0.35],
        gap: 0,
      });
    if (g.items.length > 60) doc.para(`... e mais ${g.items.length - 60} local(is).`, 7.8, { indent: 18 });
  });

  if (a.surface?.length) {
    doc.heading("3. Superfície de ataque (rotas e entradas)");
    doc.para("Cada rota abaixo é uma porta de entrada. L = exige login, V = valida dados, R = limita tentativas.", 8.5);
    for (const r of a.surface.slice(0, 200))
      doc.para(
        `${r.methods.join(",").padEnd(10)} ${r.path}   [${r.auth ? "L" : "-"}${r.validation ? "V" : "-"}${r.rateLimit ? "R" : "-"}] ${r.kind}  (${r.file})`,
        7.8,
        { gap: 0, rgb: r.auth ? [0.2, 0.2, 0.25] : [0.7, 0.2, 0.1] },
      );
  }

  if (a.defenses?.length) {
    doc.heading("4. Barreiras de defesa");
    for (const d of a.defenses) {
      const mark = d.ok === true ? "OK " : d.ok === false ? "FALTA" : "N/A";
      doc.para(`${mark}  ${d.label}`, 9.5, { bold: true, gap: 1, rgb: d.ok === false ? [0.7, 0.15, 0.1] : d.ok ? [0.12, 0.5, 0.25] : [0.4, 0.4, 0.45] });
      if (d.ok !== true) doc.para(d.how, 8.5, { indent: 14, gap: 3 });
    }
  }

  doc.heading("5. Metodologia e ferramentas");
  const tools = [
    "Scanner estático da Nexus (chaves, configurações, SQL/RLS, rotas e defesas)",
    "Base pública de vulnerabilidades OSV (osv.dev) para as dependências",
    a.aiModel ? `Revisão de código por IA com conferência por segunda IA (${a.aiModel})` : null,
    ...Object.entries(a.deep?.tools ?? {}).map(([k, v]) => `${k}: ${v}`),
    a.deep?.rls?.checked ? `Banco de teste: ${a.deep.rls.applied} migração(ões) aplicadas e RLS conferido tabela por tabela` : null,
    a.deep?.probe ? `Teste no site ${a.deep.probe.url}: ${a.deep.probe.open} rota(s) abertas, ${a.deep.probe.closed} fechadas` : null,
  ].filter(Boolean) as string[];
  for (const t of tools) doc.para(`- ${t}`, 9, { gap: 1 });

  doc.heading("6. Limites desta auditoria");
  doc.para(
    "Esta auditoria cobre a versão do código identificada pela impressão digital acima, na data de emissão. Nenhuma análise garante ausência total de falhas: lógica de negócio, configurações feitas fora do código (painel do provedor, DNS, chaves de produção) e mudanças posteriores não estão cobertas. Testes no site publicado foram feitos sem gravar dados (somente leitura e requisições inválidas de propósito). Recomenda-se nova auditoria a cada versão publicada.",
    9,
  );

  doc.ensure(110);
  doc.y -= 50;
  doc.ops.push(`0.2 0.2 0.25 RG 0.6 w ${M} ${doc.y} m ${M + 210} ${doc.y} l S ${W - M - 210} ${doc.y} m ${W - M} ${doc.y} l S`);
  doc.text("Responsável técnico", M, doc.y - 14, 9);
  doc.text("Cliente", W - M - 210, doc.y - 14, 9);
  return doc.build();
}
