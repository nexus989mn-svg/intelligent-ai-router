// Recovery Engine — retenta e troca de ferramenta quando algo falha.

import type { MissionStep, ToolDefinition } from "./types";

export interface RecoveryOptions {
  maxAttempts?: number;
  alternates: ToolDefinition[];
}

export interface RecoveryPlan {
  nextTool?: string;
  attempt: number;
  giveUp: boolean;
}

export function planRecovery(
  step: MissionStep,
  attempt: number,
  opts: RecoveryOptions,
): RecoveryPlan {
  const max = opts.maxAttempts ?? 3;
  if (attempt >= max) return { attempt, giveUp: true };

  const current = step.tool;
  const alternates = opts.alternates.filter((t) => t.enabled && t.slug !== current);
  const nextTool = alternates[attempt % Math.max(1, alternates.length)]?.slug;
  return { nextTool, attempt: attempt + 1, giveUp: false };
}
