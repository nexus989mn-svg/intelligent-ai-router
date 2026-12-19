// V35: qualidade do "Criar projeto": quais modelos são fortes e o que conferir antes de entregar.
export type Target = { provider_slug: string; model_id: string };

/** Sem cota no Puter: os modelos mais fortes que a fila tem, nesta ordem (o resto da fila vem depois). */
export const STRONG_FALLBACK: Target[] = [
  { provider_slug: "openrouter", model_id: "nvidia/nemotron-3-ultra-550b-a55b:free" },
  { provider_slug: "gemini", model_id: "gemini-2.5-pro" },
  { provider_slug: "ovh", model_id: "gpt-oss-120b" },
  { provider_slug: "github", model_id: "openai/gpt-4.1" },
];

const STRONG = /claude|gpt-5|gpt-4\.1(?!-mini|-nano)|codex|gemini-[\d.]+-pro|gemini-[34]|nemotron.*ultra|gpt-oss-120b|deepseek|qwen3.*(coder|235|480)|kimi|glm-[45]/i;
/** Modelo rápido/pequeno: o código sai bem abaixo do Claude. */
export function isWeakModel(model: string) {
  return !STRONG.test(model);
}
