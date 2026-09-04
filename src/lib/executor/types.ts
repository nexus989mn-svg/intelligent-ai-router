// Nexus Executor — tipos compartilhados (Nexus <-> Runner).

export const EXECUTOR_STATUSES = [
  "queued",
  "starting",
  "running",
  "waiting",
  "needs_customer",
  "needs_intervention",
  "needs_confirmation",
  "completed",
  "failed",
  "cancelled",
] as const;
export type ExecutorStatus = (typeof EXECUTOR_STATUSES)[number];

export const TERMINAL_STATUSES: ExecutorStatus[] = [
  "completed",
  "failed",
  "cancelled",
  "needs_customer",
  "needs_intervention",
  "needs_confirmation",
];

export const EXECUTOR_ACTIONS = ["book", "availability", "cancel", "reschedule", "link"] as const;
export type ExecutorAction = (typeof EXECUTOR_ACTIONS)[number];

export type StepKind =
  | "goto"
  | "click"
  | "fill"
  | "select"
  | "choose_date"
  | "choose_time"
  | "wait"
  | "screenshot"
  | "collect";

export interface PlanStep {
  id: string;
  label: string;
  kind: StepKind;
  /** Textos/rótulos candidatos usados pelo runner para resolver o elemento. */
  hints?: string[];
  value?: string;
  optional?: boolean;
  timeout?: number;
}

export interface CustomerData {
  name?: string;
  phone?: string;
  email?: string;
  notes?: string;
  [k: string]: unknown;
}

export interface TaskContext {
  action: ExecutorAction;
  url: string;
  service?: string | null;
  date?: string | null;
  time?: string | null;
  customer?: CustomerData;
  instructions?: string | null;
  /** Dicas cadastradas no site da empresa (seletores/textos específicos). */
  hints?: Record<string, unknown>;
}

export interface Evidence {
  url?: string;
  title?: string;
  text?: string;
  confirmationCode?: string | null;
  slots?: string[];
  blocker?: "captcha" | "login" | "mfa" | "blocked" | null;
  missingFields?: string[];
  stepsCompleted?: number;
  stepsTotal?: number;
  failedStep?: string | null;
}
