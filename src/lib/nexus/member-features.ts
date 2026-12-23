// V44 — o que cada membro tem no painel dele. Compartilhado entre servidor e telas (sem ícones).
//
// - OWN: sempre aparecem para todo membro ativo, e mostram SÓ o que é dele (fila, uso, registros, chave…).
// - Autorizáveis: cada aba do seu menu vira uma caixinha em Membros. Só aparece para o membro se você marcar.
//   `ready: false` = ainda roda com as suas contas por dentro; a caixinha fica travada até ser adaptada.
// - NEVER: nunca aparecem para membro (Biblioteca; Agentes vai virar a área coletiva).

export const OWN_SECTIONS = ["dashboard", "monitoring", "logs", "providers", "credentials", "queue", "api_hub", "skills", "account"] as const;
export const NEVER_FOR_MEMBERS = ["knowledge", "members"] as const;

export type MemberFeature = { id: string; label: string; group: string; ready: boolean; hint?: string };

export const MEMBER_FEATURES: MemberFeature[] = [
  { id: "chat", label: "Chat da Nexus", group: "Conversa", ready: true, hint: "Conversar com as IAs dele, anexar arquivos, buscar na web" },
  { id: "build", label: "Criar projeto", group: "Criação", ready: true, hint: "Site, sistema e modo livre, com o motor no GitHub dele" },
  // V46: Agentes e AI OS são do admin; ele libera por caixinha quando quiser (cada membro vê só os dele)
  { id: "agents", label: "Agentes (atendimento)", group: "Inteligência", ready: false, hint: "Criar e testar agentes; clientes e contratos só dele" },
  { id: "ai_os", label: "AI OS", group: "Inteligência", ready: false },
  { id: "ai_center", label: "Modelos e especialidades", group: "Gateway IA", ready: false },
  { id: "omniroute_panel", label: "Painel do OmniRoute", group: "Gateway IA", ready: false },
  { id: "smart_routing", label: "Smart Routing", group: "Gateway IA", ready: false },
  { id: "n8n", label: "Conexão n8n", group: "Gateway IA", ready: false },
  { id: "puter_team", label: "Time do Puter", group: "Inteligência", ready: false },
  { id: "executor", label: "Executor", group: "Automação", ready: false },
  { id: "missions", label: "Missões", group: "Automação", ready: false },
  { id: "nexus_bolt", label: "Nexus Bolt", group: "Automação", ready: false },
  { id: "dev_engine", label: "Motor de desenvolvimento", group: "Automação", ready: false },
  { id: "flows_guide", label: "Fluxos n8n", group: "Automação", ready: false },
  { id: "design_studio", label: "Design Studio", group: "Criação", ready: false },
  { id: "media_queue", label: "Imagem & Vídeo", group: "Criação", ready: false },
  { id: "voice_queue", label: "Voz", group: "Criação", ready: false },
  { id: "mesh3d", label: "Gerador 3D", group: "Criação", ready: false },
  { id: "film_studio", label: "Filmes em código", group: "Criação", ready: false },
  { id: "security", label: "Segurança", group: "Sistema", ready: false },
  { id: "security_lab", label: "Security Lab", group: "Sistema", ready: false },
  { id: "system", label: "Sistema", group: "Sistema", ready: false },
];

export const READY_FEATURES = new Set(MEMBER_FEATURES.filter((f) => f.ready).map((f) => f.id));
export const KNOWN_FEATURES = new Set(MEMBER_FEATURES.map((f) => f.id));
