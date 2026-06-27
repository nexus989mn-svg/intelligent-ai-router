// Learning Engine — agregadores puros sobre LearningRecord[].

import type { LearningRecord } from "./types";

export interface ToolStats {
  tool: string;
  total: number;
  successRate: number;
  avgQuality: number;
  avgDurationMs: number;
}

export function aggregate(records: LearningRecord[]): ToolStats[] {
  const byTool = new Map<string, LearningRecord[]>();
  for (const r of records) {
    const arr = byTool.get(r.tool) ?? [];
    arr.push(r);
    byTool.set(r.tool, arr);
  }
  const out: ToolStats[] = [];
  for (const [tool, arr] of byTool) {
    const total = arr.length;
    const success = arr.filter((r) => r.success).length;
    const avgQuality =
      arr.reduce((a, r) => a + (r.quality ?? 0.5), 0) / total;
    const avgDuration =
      arr.reduce((a, r) => a + (r.durationMs ?? 0), 0) / total;
    out.push({
      tool,
      total,
      successRate: success / total,
      avgQuality,
      avgDurationMs: avgDuration,
    });
  }
  return out.sort((a, b) => b.successRate - a.successRate);
}

export function record(
  tool: string,
  success: boolean,
  extra: Partial<LearningRecord> = {},
): LearningRecord {
  return { tool, success, ...extra };
}
