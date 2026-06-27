// Nexus Upgrade — tipos compartilhados dos engines internos.
// Adicionado de forma puramente aditiva. Não substitui nada existente.

export type MissionStatus =
  | "pending"
  | "planning"
  | "running"
  | "recovering"
  | "completed"
  | "failed"
  | "cancelled";

export type StepStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "skipped";

export interface MissionStep {
  id?: string;
  order: number;
  type: string;
  tool?: string;
  status: StepStatus;
  input?: Record<string, unknown>;
  output?: Record<string, unknown>;
  error?: string | null;
}

export interface Mission {
  id?: string;
  objective: string;
  status: MissionStatus;
  plan: MissionStep[];
  result?: Record<string, unknown> | null;
  context?: Record<string, unknown>;
  createdBy?: string | null;
}

export interface ToolDefinition {
  slug: string;
  name: string;
  category: string;
  preferredBrowser?: string;
  enabled: boolean;
  config?: Record<string, unknown>;
}

export interface BrowserDefinition {
  slug: string;
  name: string;
  engine: "chromium" | "firefox" | "webkit" | string;
  userAgent?: string;
  enabled: boolean;
}

export interface ReferenceItem {
  source: string;
  url: string;
  title?: string;
  metadata?: Record<string, unknown>;
}

export interface LearningRecord {
  tool: string;
  missionType?: string;
  success: boolean;
  durationMs?: number;
  quality?: number;
  notes?: string;
}

export type VisionClass =
  | "home"
  | "login"
  | "signup"
  | "captcha"
  | "cookies"
  | "popup"
  | "modal"
  | "overlay"
  | "loading"
  | "editor"
  | "templates"
  | "export"
  | "download"
  | "error"
  | "offline"
  | "unknown";

export interface VisionResult {
  class: VisionClass;
  confidence: number; // 0..1
  metadata?: Record<string, unknown>;
}
