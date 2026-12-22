// Construção e correção: Claude/Codex do Puter quando ativo; depois só modelos com tier gratuito explícito.
export type Target = { provider_slug: string; model_id: string };
export const STRONG_FALLBACK: Target[] = [
  { provider_slug: "openrouter", model_id: "qwen/qwen-2.5-coder-32b-instruct:free" },
  { provider_slug: "openrouter", model_id: "deepseek/deepseek-r1:free" },
  { provider_slug: "openrouter", model_id: "deepseek/deepseek-chat-v3-0324:free" },
  { provider_slug: "groq", model_id: "qwen/qwen3-32b" },
  { provider_slug: "gemini", model_id: "gemini-2.5-flash" },
];
// V38: "\\." dentro da regex procurava uma barra invertida, então o Gemini 2.5 Flash era marcado como fraco por engano.
// Claude/Codex/GPT-5 (Puter) também contam como fortes.
const STRONG = /claude|codex|gpt-5|qwen.*coder|deepseek|qwen3|gemini-2\.5-(flash|pro)|gemini-[34]/i;
export function isWeakModel(model: string) { return !STRONG.test(model); }
