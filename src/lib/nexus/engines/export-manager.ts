// Export Manager — empacota resultados de missões (metadados).

import type { Mission } from "./types";

export interface ExportPackage {
  mission: {
    id?: string;
    objective: string;
    status: string;
  };
  artifacts: Array<{ name: string; url?: string; bytes?: number; mime?: string }>;
  createdAt: string;
  format: "json";
}

export function buildExport(
  mission: Mission,
  artifacts: ExportPackage["artifacts"] = [],
): ExportPackage {
  return {
    mission: {
      id: mission.id,
      objective: mission.objective,
      status: mission.status,
    },
    artifacts,
    createdAt: new Date().toISOString(),
    format: "json",
  };
}

export function serializeExport(pkg: ExportPackage): string {
  return JSON.stringify(pkg, null, 2);
}
