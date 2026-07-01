// Bolt Action schema — compartilhado entre server functions e UI.
// Sem lógica de IA. Apenas tipos.

export type BoltActionKind =
  | "create_file" | "replace_file" | "delete_file" | "create_folder" | "move_file"
  | "run_command" | "install_package" | "run_build" | "run_preview" | "run_tests"
  | "commit_git" | "push_git" | "pull_git" | "deploy_project" | "custom";

export type BoltActionStatus =
  | "queued" | "dispatching" | "running" | "succeeded" | "failed" | "cancelled" | "awaiting_runner";

export interface BoltAction {
  id: string;
  project_id: string;
  runner_id: string | null;
  kind: BoltActionKind;
  payload: Record<string, unknown>;
  status: BoltActionStatus;
  requested_by: string | null;
  source: string;
  result: unknown;
  error: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
}

export const ACTION_KINDS: { value: BoltActionKind; label: string; group: string }[] = [
  { value: "create_file", label: "Criar arquivo", group: "Arquivos" },
  { value: "replace_file", label: "Substituir arquivo", group: "Arquivos" },
  { value: "delete_file", label: "Excluir arquivo", group: "Arquivos" },
  { value: "create_folder", label: "Criar pasta", group: "Arquivos" },
  { value: "move_file", label: "Mover arquivo", group: "Arquivos" },
  { value: "run_command", label: "Executar comando", group: "Shell" },
  { value: "install_package", label: "Instalar pacote", group: "Shell" },
  { value: "run_build", label: "Rodar build", group: "Build" },
  { value: "run_tests", label: "Rodar testes", group: "Build" },
  { value: "run_preview", label: "Iniciar preview", group: "Build" },
  { value: "commit_git", label: "Git commit", group: "Git" },
  { value: "push_git", label: "Git push", group: "Git" },
  { value: "pull_git", label: "Git pull", group: "Git" },
  { value: "deploy_project", label: "Deploy", group: "Deploy" },
  { value: "custom", label: "Comando custom", group: "Shell" },
];

/** Ações que podem ser executadas 100% dentro do Lovable (sem runner). */
export const LOCAL_ACTION_KINDS: BoltActionKind[] = [
  "create_file", "replace_file", "delete_file", "create_folder", "move_file",
];
