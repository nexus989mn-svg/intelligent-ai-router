// Decision Engine — escolhe a melhor ferramenta para um tipo de tarefa
// usando preferências + histórico do Learning Engine (quando disponível).

import type { LearningRecord, ToolDefinition } from "./types";

export interface DecisionInput {
  taskKind: string;
  candidates: ToolDefinition[];
  history?: LearningRecord[];
}

interface Score {
  tool: string;
  score: number;
}

export function rankTools(input: DecisionInput): Score[] {
  const { candidates, history = [], taskKind } = input;
  return candidates
    .filter((t) => t.enabled)
    .map((tool) => {
      const stats = history.filter(
        (h) => h.tool === tool.slug && (!h.missionType || h.missionType === taskKind),
      );
      const total = stats.length || 1;
      const successRate =
        stats.reduce((acc, s) => acc + (s.success ? 1 : 0), 0) / total;
      const avgQuality =
        stats.reduce((acc, s) => acc + (s.quality ?? 0.5), 0) / total;
      const avgDuration =
        stats.reduce((acc, s) => acc + (s.durationMs ?? 5000), 0) / total;
      const speedScore = 1 / (1 + avgDuration / 10_000);
      const score = successRate * 0.5 + avgQuality * 0.3 + speedScore * 0.2;
      return { tool: tool.slug, score };
    })
    .sort((a, b) => b.score - a.score);
}

export function pickBestTool(input: DecisionInput): string | null {
  const ranked = rankTools(input);
  return ranked[0]?.tool ?? null;
}
