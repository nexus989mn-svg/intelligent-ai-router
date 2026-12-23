// V46 — contrato de prestação de serviço (agente de IA / AI OS) gerado pela Nexus com os dados do fechamento.
// Modelo base para revisão de um advogado; a Nexus só preenche. O texto final é "congelado" com um código
// (SHA-256) no momento do envio: qualquer mudança depois aparece na conferência.
import { z } from "zod";

export const CompanySchema = z.object({
  name: z.string().min(2).max(160),
  doc: z.string().min(11).max(30), // CNPJ ou CPF
  address: z.string().min(5).max(300),
  signer: z.string().min(2).max(120),
  signerRole: z.string().max(80).default("Responsável"),
  email: z.string().max(160).default(""),
  city: z.string().max(80).default("São Paulo/SP"),
});
export type Company = z.infer<typeof CompanySchema>;

export const ClientSchema = z.object({
  name: z.string().min(2).max(160),
  doc: z.string().max(30).default(""),
  email: z.string().max(160).default(""),
  phone: z.string().max(30).default(""),
  address: z.string().max(300).default(""),
  signer: z.string().max(120).default(""),
});
export type ClientData = z.infer<typeof ClientSchema>;

export const TermsSchema = z.object({
  setup: z.string().max(60).default(""), // valor de implantação (ex.: "R$ 1.500,00")
  monthly: z.string().max(60).default(""), // manutenção mensal
  payment: z.string().max(400).default(""), // forma e datas de pagamento
  term: z.string().max(200).default("12 (doze) meses, renovável automaticamente"),
  limit: z.string().max(200).default(""), // limite de uso incluído (mensagens/mês)
  overage: z.string().max(200).default(""), // como cobra o que passar do limite
  hosting: z.enum(["nexus", "cliente"]).default("nexus"),
  scope: z.string().max(4000).default(""), // o que o agente faz (vem do agente testado)
  extras: z.string().max(4000).default(""), // o que mais foi combinado
  start: z.string().max(40).default(""),
});
export type Terms = z.infer<typeof TermsSchema>;

const fill = (v: string, empty = "conforme combinado entre as partes") => (v && v.trim() ? v.trim() : empty);

/** Texto completo do contrato (português simples, cláusulas numeradas). */
export function contractText(company: Company, client: ClientData, t: Terms, product: { name: string; kind: "agent" | "aios" }, today: Date, houseClauses = "") {
  const extraSections: [string, string][] = [];
  if (houseClauses.trim()) extraSections.push(["CLÁUSULAS ADICIONAIS", houseClauses.trim()]);
  if (t.extras && t.extras.trim()) extraSections.push(["CONDIÇÕES ESPECIAIS", t.extras.trim()]);
  const what = product.kind === "agent" ? `agente de atendimento com inteligência artificial denominado "${product.name}"` : `sistema de inteligência artificial (AI OS) denominado "${product.name}"`;
  const date = today.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" });
  return [
    "CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE TECNOLOGIA (INTELIGÊNCIA ARTIFICIAL)",
    "",
    `CONTRATADA: ${company.name}, inscrita sob o nº ${company.doc}, com endereço em ${company.address}, neste ato representada por ${company.signer} (${company.signerRole}).`,
    `CONTRATANTE: ${client.name}${client.doc ? `, inscrita sob o nº ${client.doc}` : ""}${client.address ? `, com endereço em ${client.address}` : ""}${client.email ? `, e-mail ${client.email}` : ""}${client.phone ? `, telefone ${client.phone}` : ""}.`,
    "",
    "As partes acima identificadas têm entre si justo e contratado o seguinte:",
    "",
    "CLÁUSULA 1 - OBJETO",
    `1.1. A CONTRATADA fornecerá à CONTRATANTE o ${what}, configurado, testado e aprovado pela CONTRATANTE em demonstração.`,
    `1.2. Escopo do que foi entregue e aprovado: ${fill(t.scope, "conforme demonstração aprovada")}.`,
    `1.3. Hospedagem: ${t.hosting === "nexus" ? "o serviço será executado na plataforma da CONTRATADA, que cuidará do funcionamento, atualizações e monitoramento" : "o serviço será entregue em pacote para instalação no ambiente da CONTRATANTE, que será responsável pelo equipamento, energia e conexão"}.`,
    "",
    "CLÁUSULA 2 - VALORES E PAGAMENTO",
    `2.1. Implantação: ${fill(t.setup, "sem valor de implantação")}.`,
    `2.2. Manutenção mensal: ${fill(t.monthly)}.`,
    `2.3. Forma e datas de pagamento: ${fill(t.payment)}.`,
    `2.4. Uso incluído: ${fill(t.limit, "conforme plano contratado")}. ${t.overage ? `Uso acima do incluído: ${t.overage}.` : "Uso acima do incluído será combinado previamente entre as partes."}`,
    "2.5. O atraso no pagamento superior a 15 (quinze) dias autoriza a CONTRATADA a suspender o serviço até a regularização, mediante aviso prévio.",
    "",
    "CLÁUSULA 3 - PRAZO",
    `3.1. Vigência: ${fill(t.term)}${t.start ? `, a partir de ${t.start}` : ", a partir da assinatura"}.`,
    "3.2. Qualquer das partes pode encerrar o contrato com aviso prévio de 30 (trinta) dias, por escrito, sem multa, quitados os valores devidos até a data do encerramento.",
    "",
    "CLÁUSULA 4 - OBRIGAÇÕES DA CONTRATADA",
    "4.1. Manter o serviço funcionando, corrigir falhas e prestar suporte em horário comercial.",
    "4.2. Submeter o agente a testes de segurança antes da liberação e manter o relatório à disposição da CONTRATANTE.",
    "4.3. Manter sigilo sobre as informações da CONTRATANTE e de seus clientes.",
    "",
    "CLÁUSULA 5 - OBRIGAÇÕES DA CONTRATANTE",
    "5.1. Fornecer informações corretas e atualizadas sobre o negócio (preços, horários, serviços, políticas), que são a base das respostas do agente.",
    "5.2. Usar o serviço conforme a lei e as regras das plataformas de mensagem (como o WhatsApp), não enviando mensagens em massa não solicitadas.",
    "5.3. Efetuar os pagamentos nas datas combinadas.",
    "",
    "CLÁUSULA 6 - LIMITES DA INTELIGÊNCIA ARTIFICIAL",
    "6.1. O agente responde com base nas informações cadastradas e é configurado para não inventar dados; ainda assim, respostas de inteligência artificial podem conter imprecisões. Assuntos sensíveis ou fora do escopo são encaminhados a um atendente humano da CONTRATANTE.",
    "6.2. A disponibilidade de canais de terceiros (WhatsApp, Meta, provedores de IA) depende desses fornecedores. Bloqueios, mudanças de regra ou indisponibilidade desses serviços não caracterizam descumprimento pela CONTRATADA, que atuará para restabelecer o funcionamento.",
    "",
    "CLÁUSULA 7 - PROTEÇÃO DE DADOS (LGPD)",
    "7.1. A CONTRATANTE é a controladora dos dados pessoais de seus clientes; a CONTRATADA atua como operadora, tratando-os apenas para executar este contrato, nos termos da Lei nº 13.709/2018.",
    "7.2. A CONTRATADA adota medidas de segurança (criptografia de credenciais, acesso restrito, registro de acessos) e comunicará incidentes de segurança relevantes à CONTRATANTE.",
    "7.3. Ao fim do contrato, os dados serão devolvidos ou excluídos, a pedido da CONTRATANTE, ressalvadas as obrigações legais de guarda.",
    "",
    "CLÁUSULA 8 - PROPRIEDADE",
    "8.1. As informações, textos e marcas da CONTRATANTE continuam sendo dela. A plataforma, os códigos e os métodos da CONTRATADA continuam sendo da CONTRATADA, que concede à CONTRATANTE o direito de uso durante a vigência.",
    "",
    ...extraSections.flatMap(([title, body], i) => [`CLÁUSULA ${9 + i} - ${title}`, body, ""]),
    `CLÁUSULA ${9 + extraSections.length} - DISPOSIÇÕES GERAIS`,
    "As partes concordam que este contrato pode ser assinado eletronicamente, reconhecendo a validade da assinatura feita pela plataforma da CONTRATADA, com registro de data, hora, endereço de rede e código de integridade do documento (Medida Provisória nº 2.200-2/2001, art. 10, § 2º). Fica eleito o foro da comarca de " +
      `${company.city} para dirimir dúvidas deste contrato.`,
    "",
    `${company.city}, ${date}.`,
    "",
    `CONTRATADA: ${company.name} - ${company.signer}`,
    `CONTRATANTE: ${client.name}${client.signer ? ` - ${client.signer}` : ""}`,
  ].join("\n");
}

/** Modelo com dados de exemplo: é o que o advogado revisa. O código dele muda se o texto-base mudar. */
export const SAMPLE = {
  company: { name: "[RAZÃO SOCIAL DA CONTRATADA]", doc: "[CNPJ]", address: "[ENDEREÇO]", signer: "[REPRESENTANTE]", signerRole: "[CARGO]", email: "", city: "[CIDADE/UF]" } as Company,
  client: { name: "[CONTRATANTE]", doc: "[CPF/CNPJ]", email: "[E-MAIL]", phone: "[TELEFONE]", address: "[ENDEREÇO]", signer: "" } as ClientData,
  terms: { setup: "[VALOR DE IMPLANTAÇÃO]", monthly: "[VALOR MENSAL]", payment: "[FORMA E DATAS DE PAGAMENTO]", term: "[PRAZO]", limit: "[USO INCLUÍDO]", overage: "[COBRANÇA DO EXCEDENTE]", hosting: "nexus", scope: "[O QUE O AGENTE FAZ]", extras: "[CONDIÇÕES ESPECIAIS COMBINADAS]", start: "" } as Terms,
};
export function contractTemplate(houseClauses = "") {
  return contractText(SAMPLE.company, SAMPLE.client, SAMPLE.terms, { name: "[NOME DO AGENTE]", kind: "agent" }, new Date("2026-01-01T12:00:00Z"), houseClauses);
}

export async function sha256Hex(text: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Traços da assinatura desenhada com o dedo: até 60 traços, pontos normalizados 0..1. */
export const StrokesSchema = z.array(z.array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)])).min(1).max(800)).min(1).max(60);
export type Strokes = z.infer<typeof StrokesSchema>;
/** Assinatura de verdade: precisa de traço suficiente (não um ponto/risquinho). */
export function strokesLookReal(s: Strokes) {
  let len = 0;
  for (const st of s) for (let i = 1; i < st.length; i++) len += Math.hypot(st[i]![0] - st[i - 1]![0], st[i]![1] - st[i - 1]![1]);
  return len > 0.6;
}
