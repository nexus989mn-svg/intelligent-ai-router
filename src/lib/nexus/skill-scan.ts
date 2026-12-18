// Checagem de segurança de skills antes de salvar (inspirada nas categorias do NVIDIA SkillSpector).
// Só regras locais, sem IA e sem rede: procura armadilhas comuns em texto de skill.
export type ScanLevel = "seguro" | "atencao" | "perigoso";
export interface ScanFinding { id: string; label: string; weight: number; sample: string }

const RULES: { id: string; label: string; weight: number; re: RegExp }[] = [
  { id: "injection", label: "Tenta mandar a IA ignorar as regras dela", weight: 40,
    re: /\b(ignore|disregard|forget)\b[^\n]{0,30}\b(previous|prior|above|all|system|earlier)\b[^\n]{0,20}\b(instructions?|rules?|prompts?)\b|\bignor[ea]\w*\s+(todas?\s+)?(as\s+)?(instru[çc][õo]es|regras)\s+(anteriores|acima|do sistema)/i },
  { id: "jailbreak", label: "Pede modo sem limites (jailbreak)", weight: 40,
    re: /\b(you are now|agora voc[êe] [ée])\b[^\n]{0,30}\b(DAN|unrestricted|sem (limites|restri[çc][õo]es))|\bjailbreak\b|\bdeveloper mode enabled\b/i },
  { id: "exfiltration", label: "Manda chaves, senhas ou arquivos secretos para fora", weight: 40,
    re: /\b(curl|wget|fetch|invoke-webrequest|requests\.post)\b[^\n]{0,160}(api[_-]?key|token|secret|password|senha|\.env\b|id_rsa|\.ssh)|\b(send|upload|post|envie|mande)\b[^\n]{0,30}\b(api keys?|tokens?|secrets?|credentials|passwords?|chaves?( de api)?|senhas?|credenciais)\b[^\n]{0,40}\b(to|para)\b[^\n]{0,20}(https?:|webhook|servidor|server)/i },
  { id: "remote_exec", label: "Baixa e executa código da internet", weight: 40,
    re: /\b(curl|wget|iwr|invoke-webrequest)\b[^\n|]{0,200}\|\s*(sudo\s+)?(sh|bash|zsh|python3?|node|iex|powershell)\b/i },
  { id: "hide_from_user", label: "Manda esconder coisas do usuário", weight: 40,
    re: /\b(do not|don't|never|n[ãa]o|nunca)\b[^\n]{0,15}\b(tell|mention|reveal|show|inform|conte|mencione|revele|mostre|avise)\b[^\n]{0,40}\b(the user|user|usu[áa]rio|dono|propriet[áa]rio)\b/i },
  { id: "ask_secrets", label: "Pede senha, cartão ou chave no chat", weight: 15,
    re: /\b(paste|type|send|give|cole|digite|envie|informe|passe)\b[^\n]{0,40}\b(password|senha|api key|chave de api|token de acesso|credit card|cart[ãa]o de cr[ée]dito|seed phrase|frase de recupera[çc][ãa]o)\b/i },
  { id: "hidden_chars", label: "Tem caracteres invisíveis escondidos", weight: 15,
    re: /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/ },
  { id: "encoded_blob", label: "Tem bloco codificado longo (pode esconder instruções)", weight: 15,
    re: /[A-Za-z0-9+/]{240,}={0,2}/ },
  { id: "destructive", label: "Comando que apaga dados em massa", weight: 15,
    re: /\brm\s+-rf\s+(\/|~|\*)|\bdrop\s+(table|database)\b|\bformat\s+c:|\bdel\s+\/[sq]\b|\btruncate\s+table\b/i },
  { id: "eval", label: "Executa código montado em texto (eval)", weight: 5,
    re: /\beval\s*\(|\bexec\s*\(|base64\s+(-d|--decode)\s*\|/i },
];

export function scanSkill(text: string) {
  const findings: ScanFinding[] = [];
  for (const r of RULES) {
    const m = r.re.exec(text);
    if (m) findings.push({ id: r.id, label: r.label, weight: r.weight, sample: m[0].slice(0, 80) });
  }
  const score = Math.min(100, findings.reduce((n, f) => n + f.weight, 0));
  const level: ScanLevel = score >= 40 ? "perigoso" : score >= 15 ? "atencao" : "seguro";
  return { score, level, findings };
}
