// Smart Routing — catálogo EXCLUSIVO de modelos GRATUITOS dos provedores já cadastrados.
// Aditivo: não altera providers, gateway, filas ou rotas existentes.
// Nenhum modelo pago/premium/enterprise entra aqui.

export type TaskKind =
  | "python"
  | "react"
  | "nextjs"
  | "node"
  | "fastapi"
  | "flutter"
  | "html_css"
  | "refactor"
  | "debug"
  | "architecture"
  | "fullsystem"
  | "crud"
  | "database"
  | "frontend"
  | "backend"
  | "mobile"
  | "docs"
  | "tests"
  | "agents"
  | "automation"
  | "reasoning"
  | "general";

export type TaskSize = "small" | "medium" | "large";

export interface FreeModel {
  provider: string; // slug do provedor já cadastrado
  model: string; // id do modelo gratuito
  label: string;
  code: number; // 0..1 força em programação
  reasoning: number; // 0..1 raciocínio complexo
  speed: number; // 0..1 velocidade
  context: number; // janela aproximada (tokens)
}

// Somente modelos com tier gratuito nos respectivos provedores.
export const FREE_MODELS: FreeModel[] = [
  // OpenRouter — variantes ":free" (sem consumo de crédito pago)
  {
    provider: "openrouter",
    model: "deepseek/deepseek-chat-v3-0324:free",
    label: "DeepSeek V3 (free)",
    code: 0.93,
    reasoning: 0.86,
    speed: 0.6,
    context: 163840,
  },
  {
    provider: "openrouter",
    model: "deepseek/deepseek-r1:free",
    label: "DeepSeek R1 (free)",
    code: 0.88,
    reasoning: 0.95,
    speed: 0.35,
    context: 163840,
  },
  {
    provider: "openrouter",
    model: "nvidia/nemotron-3-ultra-550b-a55b:free",
    label: "Nemotron 3 Ultra (free)",
    code: 0.9,
    reasoning: 0.7,
    speed: 0.7,
    context: 32768,
  },
  {
    provider: "openrouter",
    model: "meta-llama/llama-3.3-70b-instruct:free",
    label: "Llama 3.3 70B (free)",
    code: 0.78,
    reasoning: 0.78,
    speed: 0.6,
    context: 131072,
  },
  {
    provider: "openrouter",
    model: "google/gemma-3-27b-it:free",
    label: "Gemma 3 27B (free)",
    code: 0.68,
    reasoning: 0.66,
    speed: 0.72,
    context: 96000,
  },
  {
    provider: "openrouter",
    model: "mistralai/mistral-small-3.2-24b-instruct:free",
    label: "Mistral Small 3.2 (free)",
    code: 0.72,
    reasoning: 0.68,
    speed: 0.75,
    context: 96000,
  },

  // Groq — free tier
  {
    provider: "groq",
    model: "llama-3.3-70b-versatile",
    label: "Llama 3.3 70B (Groq)",
    code: 0.8,
    reasoning: 0.8,
    speed: 0.95,
    context: 131072,
  },
  {
    provider: "groq",
    model: "qwen/qwen3.8-27b",
    label: "Qwen3.8 27B (Groq)",
    code: 0.85,
    reasoning: 0.82,
    speed: 0.9,
    context: 131072,
  },
  {
    provider: "groq",
    model: "deepseek-r1-distill-llama-70b",
    label: "R1 Distill 70B (Groq)",
    code: 0.82,
    reasoning: 0.9,
    speed: 0.85,
    context: 131072,
  },
  {
    provider: "groq",
    model: "llama-3.1-8b-instant",
    label: "Llama 3.1 8B (Groq)",
    code: 0.55,
    reasoning: 0.5,
    speed: 1,
    context: 131072,
  },

  // Google Gemini — free tier
  {
    provider: "gemini",
    model: "gemini-2.0-flash",
    label: "Gemini 2.0 Flash",
    code: 0.82,
    reasoning: 0.8,
    speed: 0.9,
    context: 1000000,
  },
  {
    provider: "gemini",
    model: "gemini-2.5-flash",
    label: "Gemini 2.5 Flash",
    code: 0.88,
    reasoning: 0.88,
    speed: 0.8,
    context: 1000000,
  },
  {
    provider: "gemini",
    model: "gemini-2.0-flash-lite",
    label: "Gemini 2.0 Flash Lite",
    code: 0.65,
    reasoning: 0.6,
    speed: 0.98,
    context: 1000000,
  },

  // Cerebras — free tier
  {
    provider: "cerebras",
    model: "llama-3.3-70b",
    label: "Llama 3.3 70B (Cerebras)",
    code: 0.79,
    reasoning: 0.79,
    speed: 1,
    context: 65536,
  },
  {
    provider: "cerebras",
    model: "qwen-3-32b",
    label: "Qwen3 32B (Cerebras)",
    code: 0.85,
    reasoning: 0.82,
    speed: 0.98,
    context: 65536,
  },

  // Cloudflare Workers AI — free allowance
  {
    provider: "cloudflare",
    model: "@cf/meta/llama-3.1-8b-instruct",
    label: "Llama 3.1 8B (CF)",
    code: 0.52,
    reasoning: 0.5,
    speed: 0.9,
    context: 8192,
  },
  {
    provider: "cloudflare",
    model: "@cf/qwen/qwen1.5-14b-chat-awq",
    label: "Qwen1.5 14B (CF)",
    code: 0.55,
    reasoning: 0.52,
    speed: 0.85,
    context: 8192,
  },

  // Mistral — free tier (open models)
  {
    provider: "mistral",
    model: "mistral-small-latest",
    label: "Mistral Small",
    code: 0.72,
    reasoning: 0.7,
    speed: 0.8,
    context: 128000,
  },
  {
    provider: "mistral",
    model: "open-mistral-nemo",
    label: "Mistral Nemo",
    code: 0.6,
    reasoning: 0.58,
    speed: 0.88,
    context: 128000,
  },

  // DeepInfra — modelos abertos com tier gratuito
  {
    provider: "deepinfra",
    model: "meta-llama/Meta-Llama-3.1-8B-Instruct",
    label: "Llama 3.1 8B (DeepInfra)",
    code: 0.55,
    reasoning: 0.52,
    speed: 0.85,
    context: 131072,
  },
  {
    provider: "deepinfra",
    model: "Qwen/Qwen2.5-Coder-32B-Instruct",
    label: "Qwen2.5 Coder 32B (DeepInfra)",
    code: 0.9,
    reasoning: 0.7,
    speed: 0.7,
    context: 32768,
  },

  // SambaNova — free tier
  {
    provider: "sambanova",
    model: "Meta-Llama-3.3-70B-Instruct",
    label: "Llama 3.3 70B (SambaNova)",
    code: 0.79,
    reasoning: 0.79,
    speed: 0.92,
    context: 131072,
  },
  {
    provider: "sambanova",
    model: "DeepSeek-R1-Distill-Llama-70B",
    label: "R1 Distill 70B (SambaNova)",
    code: 0.82,
    reasoning: 0.9,
    speed: 0.8,
    context: 131072,
  },

  // NVIDIA NIM — free tier
  {
    provider: "nvidia",
    model: "qwen/qwen2.5-coder-32b-instruct",
    label: "Qwen2.5 Coder 32B (NIM)",
    code: 0.9,
    reasoning: 0.7,
    speed: 0.7,
    context: 32768,
  },
  {
    provider: "nvidia",
    model: "nvidia/llama-3.3-nemotron-super-49b-v1",
    label: "Nemotron Super 49B",
    code: 0.8,
    reasoning: 0.86,
    speed: 0.6,
    context: 131072,
  },

  // Cohere — trial gratuito
  {
    provider: "cohere",
    model: "command-r-08-2024",
    label: "Command R",
    code: 0.6,
    reasoning: 0.62,
    speed: 0.75,
    context: 128000,
  },

  // Fireworks — modelos abertos
  {
    provider: "fireworks",
    model: "accounts/fireworks/models/qwen2p5-coder-32b-instruct",
    label: "Qwen2.5 Coder 32B (Fireworks)",
    code: 0.9,
    reasoning: 0.7,
    speed: 0.78,
    context: 32768,
  },

  // Novita — modelos abertos
  {
    provider: "novita",
    model: "qwen/qwen-2.5-72b-instruct",
    label: "Qwen2.5 72B (Novita)",
    code: 0.8,
    reasoning: 0.76,
    speed: 0.7,
    context: 32768,
  },
];

// Perfil de peso por tipo de tarefa (code / reasoning / speed / context).
const PROFILES: Record<
  TaskKind,
  { code: number; reasoning: number; speed: number; context: number }
> = {
  python: { code: 0.55, reasoning: 0.2, speed: 0.15, context: 0.1 },
  react: { code: 0.55, reasoning: 0.15, speed: 0.2, context: 0.1 },
  nextjs: { code: 0.55, reasoning: 0.2, speed: 0.15, context: 0.1 },
  node: { code: 0.55, reasoning: 0.18, speed: 0.17, context: 0.1 },
  fastapi: { code: 0.55, reasoning: 0.2, speed: 0.15, context: 0.1 },
  flutter: { code: 0.55, reasoning: 0.2, speed: 0.15, context: 0.1 },
  html_css: { code: 0.45, reasoning: 0.1, speed: 0.35, context: 0.1 },
  refactor: { code: 0.45, reasoning: 0.25, speed: 0.1, context: 0.2 },
  debug: { code: 0.4, reasoning: 0.4, speed: 0.1, context: 0.1 },
  architecture: { code: 0.25, reasoning: 0.5, speed: 0.05, context: 0.2 },
  fullsystem: { code: 0.4, reasoning: 0.3, speed: 0.05, context: 0.25 },
  crud: { code: 0.55, reasoning: 0.15, speed: 0.2, context: 0.1 },
  database: { code: 0.45, reasoning: 0.3, speed: 0.15, context: 0.1 },
  frontend: { code: 0.5, reasoning: 0.15, speed: 0.25, context: 0.1 },
  backend: { code: 0.5, reasoning: 0.25, speed: 0.15, context: 0.1 },
  mobile: { code: 0.5, reasoning: 0.2, speed: 0.2, context: 0.1 },
  docs: { code: 0.25, reasoning: 0.25, speed: 0.3, context: 0.2 },
  tests: { code: 0.5, reasoning: 0.25, speed: 0.15, context: 0.1 },
  agents: { code: 0.35, reasoning: 0.45, speed: 0.1, context: 0.1 },
  automation: { code: 0.45, reasoning: 0.25, speed: 0.2, context: 0.1 },
  reasoning: { code: 0.15, reasoning: 0.65, speed: 0.05, context: 0.15 },
  general: { code: 0.4, reasoning: 0.3, speed: 0.2, context: 0.1 },
};

export function profileFor(kind: TaskKind) {
  return PROFILES[kind] ?? PROFILES.general;
}

export function contextScore(ctx: number, size: TaskSize) {
  const need = size === "large" ? 128000 : size === "medium" ? 32000 : 8000;
  return Math.min(1, ctx / need);
}

export const TASK_LABELS: Record<TaskKind, string> = {
  python: "Python",
  react: "React",
  nextjs: "Next.js",
  node: "Node",
  fastapi: "FastAPI",
  flutter: "Flutter",
  html_css: "HTML/CSS",
  refactor: "Refatoração",
  debug: "Debugging",
  architecture: "Arquitetura",
  fullsystem: "Sistema completo",
  crud: "CRUD",
  database: "Banco de dados",
  frontend: "Frontend",
  backend: "Backend",
  mobile: "Mobile",
  docs: "Documentação",
  tests: "Testes",
  agents: "Agentes",
  automation: "Automações",
  reasoning: "Raciocínio complexo",
  general: "Geral",
};
