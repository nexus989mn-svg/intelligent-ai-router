// Construção e correção: Claude/Codex do Puter quando ativo; depois só modelos com tier gratuito explícito.
export type Target = { provider_slug: string; model_id: string };
export const STRONG_FALLBACK: Target[] = [
  // V49: só modelos que estão respondendo hoje (os antigos saíram do ar e derrubavam o provedor inteiro na fila)
  { provider_slug: "gemini", model_id: "gemini-2.5-flash" },
  { provider_slug: "groq", model_id: "qwen/qwen3.8-27b" },
  { provider_slug: "openrouter", model_id: "nvidia/nemotron-3-ultra-550b-a55b:free" },
];
// V38: "\\." dentro da regex procurava uma barra invertida, então o Gemini 2.5 Flash era marcado como fraco por engano.
// Claude/Codex/GPT-5 (Puter) também contam como fortes.
const STRONG = /claude|codex|gpt-5|qwen.*coder|deepseek|qwen3|nemotron-3-ultra|gemini-2\.5-(flash|pro)|gemini-[34]/i;
export function isWeakModel(model: string) { return !STRONG.test(model); }
