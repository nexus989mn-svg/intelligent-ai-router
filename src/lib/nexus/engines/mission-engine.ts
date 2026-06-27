// Mission Engine — interpreta objetivos e gera um plano de etapas.
// Serviço interno, puro. Não expõe APIs novas.

import type { Mission, MissionStep } from "./types";

export interface PlanOptions {
  defaultTool?: string;
  maxSteps?: number;
}

/**
 * Divide um objetivo em etapas. Heurística simples e extensível.
 * Pode ser substituída no futuro por LLM sem alterar a assinatura.
 */
export function planMission(objective: string, opts: PlanOptions = {}): MissionStep[] {
  const max = Math.max(1, opts.maxSteps ?? 8);
  const text = objective.trim().toLowerCase();
  const steps: MissionStep[] = [];

  let order = 0;
  const push = (type: string, input?: Record<string, unknown>, tool?: string) => {
    steps.push({ order: order++, type, tool, status: "pending", input });
  };

  push("understand_objective", { objective });
  push("collect_references");

  if (/logo|marca|brand/.test(text)) {
    push("design", { kind: "logo" }, opts.defaultTool ?? "canva");
  } else if (/post|social|instagram|carrossel/.test(text)) {
    push("design", { kind: "social_post" }, opts.defaultTool ?? "canva");
  } else if (/v[íi]deo|reels|short/.test(text)) {
    push("design", { kind: "video" }, opts.defaultTool ?? "canva");
  } else if (/edit(ar)?|retocar|remover\s+fundo/.test(text)) {
    push("design", { kind: "edit" }, opts.defaultTool ?? "photopea");
  } else {
    push("design", { kind: "generic" }, opts.defaultTool ?? "canva");
  }

  push("quality_check");
  push("export_result");
  push("register_learning");

  return steps.slice(0, max);
}

export function createMission(objective: string, opts: PlanOptions = {}): Mission {
  return {
    objective,
    status: "planning",
    plan: planMission(objective, opts),
    context: {},
  };
}
