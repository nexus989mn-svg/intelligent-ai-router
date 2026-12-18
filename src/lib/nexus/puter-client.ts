// Puter no navegador: dá acesso ao Claude sem chave de API (o uso sai do crédito da conta Puter).
// Só roda no navegador de quem está usando a Nexus; o servidor nunca vê a conta Puter.
const KEY = "nexus-puter";
const SRC = "https://js.puter.com/v2/";
/** Modelos do Claude tentados em ordem (o primeiro que responder fica). */
export const PUTER_CLAUDE_MODELS = ["claude-sonnet-5", "claude-sonnet-4-6", "claude-opus-4-8"];

declare global {
  interface Window {
    puter?: any;
  }
}

let loading: Promise<any> | null = null;
export function loadPuter(): Promise<any> {
  if (typeof window === "undefined") return Promise.reject(new Error("Só no navegador"));
  if (window.puter) return Promise.resolve(window.puter);
  loading ??= new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = SRC;
    s.async = true;
    s.onload = () => (window.puter ? ok(window.puter) : fail(new Error("Puter não carregou")));
    s.onerror = () => {
      loading = null;
      fail(new Error("Não deu para carregar o Puter"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export const puterOn = () => {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};
const remember = (on: boolean) => {
  try {
    if (on) window.localStorage.setItem(KEY, "1");
    else window.localStorage.removeItem(KEY);
  } catch {
    /* sem armazenamento: vale só nesta aba */
  }
};

/** Abre o login do Puter (precisa vir de um toque do usuário por causa da janela). */
export async function connectPuter() {
  const p = await loadPuter();
  if (!(await p.auth.isSignedIn())) await p.auth.signIn();
  if (!(await p.auth.isSignedIn())) throw new Error("Login no Puter não concluído");
  remember(true);
  return true;
}
export async function disconnectPuter() {
  remember(false);
  try {
    (await loadPuter()).auth.signOut();
  } catch {
    /* já desconectado */
  }
}

/** Texto da resposta do Puter, venha como string ou como blocos do Claude. */
export function puterText(r: any): string {
  if (typeof r === "string") return r;
  const c = r?.message?.content ?? r?.content ?? r?.text;
  if (typeof c === "string") return c;
  if (Array.isArray(c)) return c.map((b: any) => (typeof b === "string" ? b : (b?.text ?? ""))).join("");
  return typeof r?.toString === "function" && r.toString !== Object.prototype.toString ? String(r) : "";
}

/** Pergunta ao Claude pelo Puter. Lança erro se não estiver logado, sem saldo ou sem resposta. */
export async function askClaudeOnPuter(messages: any[]) {
  const p = await loadPuter();
  if (!(await p.auth.isSignedIn())) throw new Error("Puter desconectado");
  let last: any = null;
  for (const model of PUTER_CLAUDE_MODELS) {
    const t0 = Date.now();
    try {
      const r = await p.ai.chat(messages, { model, normalize: true });
      const text = puterText(r).trim();
      if (text) return { text, model, latencyMs: Date.now() - t0 };
      last = new Error("Resposta vazia");
    } catch (e: any) {
      last = e;
      const msg = String(e?.message ?? e?.error?.message ?? e).toLowerCase();
      // sem saldo ou sem login: não adianta tentar outro modelo
      if (/insufficient|credit|balance|funds|sign.?in|unauthori/.test(msg)) break;
    }
  }
  throw new Error(String(last?.message ?? last?.error?.message ?? "Puter não respondeu"));
}
