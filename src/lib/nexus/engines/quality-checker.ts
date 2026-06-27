// Quality Checker — valida saídas antes de finalizar.

export interface QualityCheck {
  ok: boolean;
  score: number; // 0..1
  issues: string[];
}

export interface QualityInput {
  hasArtifact: boolean;
  width?: number;
  height?: number;
  bytes?: number;
  format?: string;
  minWidth?: number;
  minHeight?: number;
  minBytes?: number;
}

export function checkQuality(input: QualityInput): QualityCheck {
  const issues: string[] = [];
  let score = 1;

  if (!input.hasArtifact) {
    issues.push("missing_artifact");
    score = 0;
  }
  if (input.minWidth && (input.width ?? 0) < input.minWidth) {
    issues.push("width_below_minimum");
    score -= 0.3;
  }
  if (input.minHeight && (input.height ?? 0) < input.minHeight) {
    issues.push("height_below_minimum");
    score -= 0.3;
  }
  if (input.minBytes && (input.bytes ?? 0) < input.minBytes) {
    issues.push("file_too_small");
    score -= 0.2;
  }

  score = Math.max(0, Math.min(1, score));
  return { ok: issues.length === 0, score, issues };
}
