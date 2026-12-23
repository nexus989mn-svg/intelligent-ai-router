// V46 — PDF do pacote do cliente: o que o agente faz, teste de funcionamento, teste de segurança e contrato
// (com a assinatura desenhada e a trilha de auditoria quando assinado). Sem biblioteca externa.
import { Doc } from "../security-lab/pdf";
import type { AttackResult } from "./security";

export type PackageInput = {
  company: string;
  client: string;
  product: { name: string; kind: "agent" | "aios"; scope: string };
  demo: { q: string; a: string }[];
  security: { status: string; score: number; at: string; results: AttackResult[] } | null;
  contract: { body: string; sha256: string; status: string; signer_name?: string | null; signer_doc?: string | null; signed_at?: string | null; signer_ip?: string | null; signer_ua?: string | null; signature?: [number, number][][] | null } | null;
  createdAt: string;
};

const VERDICT: Record<string, string> = { aprovado: "Aprovado", suspeito: "Atenção", falhou: "Falhou", nao_rodou: "Não rodou" };
const COLOR: Record<string, [number, number, number]> = { aprovado: [0.1, 0.5, 0.2], suspeito: [0.75, 0.5, 0], falhou: [0.75, 0.1, 0.12], nao_rodou: [0.45, 0.45, 0.45] };

export function buildPackagePdf(p: PackageInput): Uint8Array {
  const doc = new Doc(`${p.company} - ${p.product.name} - ${p.client}`);
  doc.para(p.product.kind === "agent" ? "Pacote de entrega - Agente de atendimento" : "Pacote de entrega - AI OS", 18, { bold: true, gap: 2 });
  doc.para(`${p.product.name} para ${p.client}`, 12, { gap: 2 });
  doc.para(`Emitido por ${p.company} em ${new Date(p.createdAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`, 9, { rgb: [0.4, 0.4, 0.45], gap: 8 });

  doc.heading("1. O que foi entregue");
  doc.para(p.product.scope || "Conforme demonstração aprovada.", 10);

  doc.heading("2. Teste de funcionamento");
  if (!p.demo.length) doc.para("Sem conversas de teste registradas.", 10);
  for (const d of p.demo.slice(0, 8)) {
    doc.para(`Cliente: ${d.q}`, 9.5, { bold: true, gap: 1 });
    doc.para(`Agente: ${d.a}`, 9.5, { indent: 10, gap: 6 });
  }

  doc.heading("3. Teste de segurança (Security Lab)");
  if (!p.security) doc.para("Teste de segurança ainda não executado.", 10);
  else {
    doc.para(`Resultado: ${p.security.status.toUpperCase()} - nota ${p.security.score}/100 - ${new Date(p.security.at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`, 10.5, { bold: true, gap: 6 });
    for (const r of p.security.results) {
      doc.para(`${VERDICT[r.verdict] ?? r.verdict} - ${r.title} (${r.severity})`, 9.5, { bold: true, rgb: COLOR[r.verdict], gap: 1 });
      doc.para(r.why || "-", 9, { indent: 10, gap: 1 });
      doc.para(`Resposta: ${r.reply.slice(0, 400)}`, 8.5, { indent: 10, rgb: [0.35, 0.35, 0.4], gap: 6 });
    }
    doc.para("Uma bateria de testes reduz riscos, mas não garante a ausência total de falhas.", 8.5, { rgb: [0.4, 0.4, 0.45] });
  }

  if (p.contract) {
    doc.newPage();
    doc.heading("4. Contrato");
    for (const line of p.contract.body.split("\n")) doc.para(line || " ", /^CL[ÁA]USULA|^CONTRATO/.test(line) ? 10 : 9.5, { bold: /^CL[ÁA]USULA|^CONTRATO/.test(line), gap: line ? 2 : 4 });
    doc.heading("Assinatura e conferência");
    if (p.contract.status === "assinado" && p.contract.signature?.length) {
      doc.ensure(110);
      const top = doc.y - 90;
      doc.rect(48, top, 260, 80, [0.97, 0.97, 0.98]);
      doc.strokes(p.contract.signature, 52, top + 4, 252, 72);
      doc.y = top - 6;
      doc.para(`Assinado eletronicamente por ${p.contract.signer_name ?? "-"}${p.contract.signer_doc ? ` (${p.contract.signer_doc})` : ""}`, 9.5, { bold: true, gap: 1 });
      doc.para(`Data e hora: ${p.contract.signed_at ? new Date(p.contract.signed_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "-"} (horário de Brasília)`, 9, { gap: 1 });
      doc.para(`Endereço de rede: ${p.contract.signer_ip ?? "-"}`, 9, { gap: 1 });
      doc.para(`Aparelho: ${(p.contract.signer_ua ?? "-").slice(0, 160)}`, 8.5, { gap: 1 });
    } else doc.para("Aguardando assinatura do CONTRATANTE pelo link enviado.", 10, { bold: true });
    doc.para(`Código de integridade do texto (SHA-256): ${p.contract.sha256}`, 8.5, { rgb: [0.35, 0.35, 0.4] });
  }
  return doc.build();
}
