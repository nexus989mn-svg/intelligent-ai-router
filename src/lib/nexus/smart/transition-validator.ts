// Transition Validator — atua SOMENTE durante a troca entre modelos gratuitos
// da Project Queue. Não altera respostas completas nem interfere na geração normal.

export interface TransitionIssue {
  code:
    | "unclosed_code_block"
    | "unbalanced_braces"
    | "unbalanced_parens"
    | "unbalanced_brackets"
    | "unclosed_string"
    | "incomplete_line"
    | "broken_import"
    | "invalid_json"
    | "truncated_markdown";
  detail: string;
}

export interface TransitionCheck {
  complete: boolean;
  issues: TransitionIssue[];
  /** Texto seguro (última parte incompleta isolada, sem alterar o conteúdo válido). */
  safeText: string;
  /** Trecho removido por estar truncado (será regerado pelo próximo modelo). */
  trimmed: string;
  lastCompleteLine: string;
  openFence: string | null;
}

function countOutsideStrings(text: string, open: string, close: string): number {
  let depth = 0;
  let str: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (str) {
      if (ch === "\\") {
        i++;
        continue;
      }
      if (ch === str) str = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      str = ch;
      continue;
    }
    if (ch === open) depth++;
    else if (ch === close) depth--;
  }
  return depth;
}

function hasUnclosedString(text: string): boolean {
  let str: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (str) {
      if (ch === "\\") {
        i++;
        continue;
      }
      if (ch === str) str = null;
      else if (ch === "\n" && str !== "`") return true;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") str = ch;
  }
  return str !== null && str !== "`";
}

const INCOMPLETE_TAIL =
  /(=|=>|\{|\(|\[|,|\+|-|\*|\/|:|\||&|\.|\bimport\b|\bfrom\b|\bexport\b|\bconst\b|\blet\b|\bvar\b|\bfunction\b|\bclass\b|\bdef\b|\breturn\b|\bif\b|\belse\b|\bfor\b|\bwhile\b|\basync\b|\bawait\b)\s*$/;

/** Valida a última resposta do modelo anterior antes da troca. */
export function validateTransition(raw: string): TransitionCheck {
  const text = raw ?? "";
  const issues: TransitionIssue[] = [];

  const fences = text.match(/^```[^\n]*$/gm) ?? [];
  const openFence = fences.length % 2 === 1 ? (fences[fences.length - 1] ?? "```") : null;
  if (openFence)
    issues.push({ code: "unclosed_code_block", detail: "Bloco de código sem fechamento" });

  const braces = countOutsideStrings(text, "{", "}");
  const parens = countOutsideStrings(text, "(", ")");
  const brackets = countOutsideStrings(text, "[", "]");
  if (braces > 0)
    issues.push({ code: "unbalanced_braces", detail: `${braces} chave(s) aberta(s)` });
  if (parens > 0)
    issues.push({ code: "unbalanced_parens", detail: `${parens} parêntese(s) aberto(s)` });
  if (brackets > 0)
    issues.push({ code: "unbalanced_brackets", detail: `${brackets} colchete(s) aberto(s)` });
  if (hasUnclosedString(text)) issues.push({ code: "unclosed_string", detail: "Aspas abertas" });

  const lines = text.split("\n");
  let lastIdx = lines.length - 1;
  while (lastIdx > 0 && lines[lastIdx]!.trim() === "") lastIdx--;
  const lastLine = lines[lastIdx] ?? "";

  let trimmed = "";
  let safeLines = lines.slice(0, lastIdx + 1);

  if (INCOMPLETE_TAIL.test(lastLine.trim())) {
    issues.push({ code: "incomplete_line", detail: "Última linha incompleta" });
    if (/^\s*(import|from)\b/.test(lastLine)) {
      issues.push({ code: "broken_import", detail: "Import interrompido" });
    }
    trimmed = lastLine;
    safeLines = lines.slice(0, lastIdx);
  }

  const looksJson = /^\s*[{[]/.test(text.trim()) && !/```/.test(text);
  if (looksJson) {
    try {
      JSON.parse(text.trim());
    } catch {
      issues.push({ code: "invalid_json", detail: "JSON inválido/truncado" });
    }
  }

  if (
    !openFence &&
    issues.length === 0 &&
    /[^.!?`)\]}\s]$/.test(text.trim()) &&
    text.trim().length > 200
  ) {
    issues.push({ code: "truncated_markdown", detail: "Texto possivelmente interrompido" });
  }

  const safeText = safeLines.join("\n").replace(/\s+$/, "");
  let lastComplete = "";
  for (let i = safeLines.length - 1; i >= 0; i--) {
    if (safeLines[i]!.trim() !== "") {
      lastComplete = safeLines[i]!;
      break;
    }
  }

  return {
    complete: issues.length === 0,
    issues,
    safeText,
    trimmed,
    lastCompleteLine: lastComplete,
    openFence,
  };
}

export interface ContinuityContext {
  objective: string;
  technicalSummary: string;
  filesCreated: string[];
  filesModified: string[];
  generatedCode: string;
  lastValidResponse: string;
  lastCompleteLine: string;
  currentTask: string;
  nextTask: string;
  issues: TransitionIssue[];
}

const FILE_HINT =
  /(?:^|\s|`|\/\/\s*|#\s*)([\w./-]+\.(?:tsx?|jsx?|py|json|md|css|scss|html|sql|ya?ml|toml|dart|go|rs|java|kt|rb|php|sh))/g;

export function extractFiles(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(FILE_HINT)) {
    const f = m[1]!;
    if (f.length < 120) out.add(f);
  }
  return [...out].slice(0, 40);
}

function summarize(text: string, max = 1200): string {
  const clean = text
    .replace(/```[\s\S]*?```/g, "[bloco de código]")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

/** Monta o contexto de continuidade que será enviado ao próximo modelo. */
export function buildContinuityContext(input: {
  objective: string;
  accumulated: string;
  check: TransitionCheck;
  currentTask?: string;
}): ContinuityContext {
  const acc = input.accumulated;
  const files = extractFiles(acc);
  const tailCode = acc.slice(-3000);
  return {
    objective: input.objective.slice(0, 2000),
    technicalSummary: summarize(acc),
    filesCreated: files,
    filesModified: [],
    generatedCode: tailCode,
    lastValidResponse: input.check.safeText.slice(-2000),
    lastCompleteLine: input.check.lastCompleteLine,
    currentTask: input.currentTask ?? "Continuar a geração exatamente de onde parou",
    nextTask: input.check.openFence
      ? "Continuar dentro do bloco de código aberto e fechá-lo corretamente"
      : "Concluir a parte pendente e finalizar a entrega",
    issues: input.check.issues,
  };
}

/** Serializa o contexto de continuidade como mensagem de sistema para o próximo modelo. */
export function continuityPrompt(ctx: ContinuityContext): string {
  return [
    "CONTINUAÇÃO DE GERAÇÃO (troca interna de modelo — transparente para o usuário).",
    "Você assume exatamente de onde o trecho anterior parou. NÃO reescreva, NÃO repita, NÃO se apresente, NÃO explique a troca.",
    "",
    `OBJETIVO DO PROJETO: ${ctx.objective}`,
    "",
    `RESUMO TÉCNICO DO QUE JÁ FOI FEITO:\n${ctx.technicalSummary}`,
    ctx.filesCreated.length ? `\nARQUIVOS JÁ CRIADOS/CITADOS: ${ctx.filesCreated.join(", ")}` : "",
    ctx.filesModified.length ? `ARQUIVOS MODIFICADOS: ${ctx.filesModified.join(", ")}` : "",
    "",
    `ÚLTIMA LINHA COMPLETA GERADA:\n${ctx.lastCompleteLine}`,
    "",
    `TRECHO FINAL DO CÓDIGO JÁ GERADO (não repetir):\n${ctx.generatedCode}`,
    "",
    `TAREFA ATUAL: ${ctx.currentTask}`,
    `PRÓXIMA TAREFA: ${ctx.nextTask}`,
    ctx.issues.length
      ? `\nAJUSTES DE TRANSIÇÃO DETECTADOS: ${ctx.issues.map((i) => i.detail).join("; ")}`
      : "",
    "",
    "Continue a saída imediatamente, mantendo estilo, indentação e formatação idênticos.",
  ]
    .filter(Boolean)
    .join("\n");
}
