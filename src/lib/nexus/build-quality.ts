// Apenas modelos com tier gratuito explícito para construção e correção.
export type Target = { provider_slug: string; model_id: string };
export const STRONG_FALLBACK: Target[] = [
  { provider_slug: "openrouter", model_id: "qwen/qwen-2.5-coder-32b-instruct:free" },
  { provider_slug: "openrouter", model_id: "deepseek/deepseek-r1:free" },
  { provider_slug: "openrouter", model_id: "deepseek/deepseek-chat-v3-0324:free" },
  { provider_slug: "groq", model_id: "qwen/qwen3-32b" },
  { provider_slug: "gemini", model_id: "gemini-2.5-flash" },
];
const STRONG = /qwen.*coder|deepseek|qwen3|gemini-2\\.5-flash/i;
export function isWeakModel(model: string) { return !STRONG.test(model); }
