// Vision 3 — classificador heurístico de estado de página com nível de confiança.
// Funciona offline a partir de pistas (URL, título, textos visíveis). Pode ser
// trocado por modelo real sem mudar a assinatura.

import type { VisionClass, VisionResult } from "./types";

export interface VisionInput {
  url?: string;
  title?: string;
  text?: string;
  hasInputs?: boolean;
  hasCanvas?: boolean;
  isOnline?: boolean;
}

interface Rule {
  cls: VisionClass;
  test: (i: VisionInput) => number; // retorna 0..1
}

const RULES: Rule[] = [
  { cls: "offline", test: (i) => (i.isOnline === false ? 0.95 : 0) },
  { cls: "captcha", test: (i) => /captcha|i'm not a robot|verify you are human/i.test(i.text ?? "") ? 0.9 : 0 },
  { cls: "cookies", test: (i) => /cookie|consent|aceitar cookies/i.test(i.text ?? "") ? 0.7 : 0 },
  { cls: "login", test: (i) => /sign in|log in|entrar|password|senha/i.test(i.text ?? "") ? 0.75 : 0 },
  { cls: "signup", test: (i) => /sign up|create account|cadastrar|criar conta/i.test(i.text ?? "") ? 0.7 : 0 },
  { cls: "error", test: (i) => /error|something went wrong|erro|falha/i.test(i.text ?? "") ? 0.6 : 0 },
  { cls: "loading", test: (i) => /loading|carregando|please wait/i.test(i.text ?? "") ? 0.6 : 0 },
  { cls: "editor", test: (i) => (i.hasCanvas ? 0.7 : 0) },
  { cls: "templates", test: (i) => /templates|modelos|gallery/i.test(i.text ?? "") ? 0.55 : 0 },
  { cls: "export", test: (i) => /export|exportar|download/i.test(i.text ?? "") ? 0.55 : 0 },
  { cls: "modal", test: (i) => /\bmodal\b|dialog/i.test(i.text ?? "") ? 0.5 : 0 },
  { cls: "popup", test: (i) => /popup|pop-up/i.test(i.text ?? "") ? 0.5 : 0 },
  { cls: "home", test: (i) => /home|inicio|início/i.test(i.title ?? "") ? 0.4 : 0 },
];

export function classify(input: VisionInput): VisionResult {
  let best: VisionResult = { class: "unknown", confidence: 0 };
  for (const r of RULES) {
    const c = r.test(input);
    if (c > best.confidence) best = { class: r.cls, confidence: c };
  }
  return best;
}
