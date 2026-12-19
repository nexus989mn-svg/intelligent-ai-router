// Funções da Nexus (abrem como páginas a partir do chat).
import {
  ExternalLink,
  Activity,
  BarChart3,
  Bot,
  BookOpenCheck,
  BrainCircuit,
  Bug,
  Clapperboard,
  Code2,
  Hammer,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Mic,
  MonitorPlay,
  Package,
  Palette,
  PlugZap,
  Users,
  RefreshCw,
  Rocket,
  Settings,
  ShieldCheck,
  Target,
  Workflow,
  Zap,
  type LucideIcon,
} from "lucide-react";

export type SectionId =
  | "dashboard"
  | "monitoring"
  | "logs"
  | "credentials"
  | "providers"
  | "queue"
  | "smart_routing"
  | "n8n"
  | "executor"
  | "missions"
  | "nexus_bolt"
  | "flows_guide"
  | "design_studio"
  | "media_queue"
  | "voice_queue"
  | "mesh3d"
  | "film_studio"
  | "agents"
  | "skills"
  | "knowledge"
  | "security"
  | "ai_center"
  | "omniroute_panel"
  | "dev_engine"
  | "build"
  | "api_hub"
  | "puter_team"
  | "security_lab"
  | "system";

export interface FunctionItem {
  id: SectionId;
  label: string;
  icon: LucideIcon;
  group: string;
  hint: string;
}

export const FUNCTIONS: FunctionItem[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    icon: BarChart3,
    group: "Visão geral",
    hint: "Saúde da Nexus em tempo real",
  },
  {
    id: "monitoring",
    label: "Monitoramento",
    icon: Activity,
    group: "Visão geral",
    hint: "Uso e falhas por provedor",
  },
  {
    id: "logs",
    label: "Logs",
    icon: FileText,
    group: "Visão geral",
    hint: "Cada chamada registrada",
  },
  {
    id: "agents",
    label: "Agentes",
    icon: Bot,
    group: "Inteligência",
    hint: "Especialistas por nicho",
  },
  {
    id: "skills",
    label: "Skills",
    icon: BookOpenCheck,
    group: "Inteligência",
    hint: "Superpoderes da Nexus",
  },
  { id: "knowledge", label: "Biblioteca", icon: BrainCircuit, group: "Inteligência", hint: "O que a Nexus estudou e aprendeu" },
  { id: "puter_team", label: "Time do Puter", icon: Users, group: "Inteligência", hint: "Claude, Codex, Gemini: quem faz o quê e a cota do mês" },
  { id: "api_hub", label: "API", icon: PlugZap, group: "Gateway IA", hint: "Todas as APIs, exemplos e chaves" },
  {
    id: "ai_center",
    label: "Modelos e especialidades",
    icon: BrainCircuit,
    group: "Gateway IA",
    hint: "OmniRoute, catálogo e quem faz cada tarefa",
  },
  {
    id: "omniroute_panel",
    label: "Painel do OmniRoute",
    icon: ExternalLink,
    group: "Gateway IA",
    hint: "Abrir a interface do OmniRoute",
  },
  {
    id: "providers",
    label: "Provedores",
    icon: Bot,
    group: "Gateway IA",
    hint: "Quem responde pela Nexus",
  },
  {
    id: "credentials",
    label: "Credenciais",
    icon: KeyRound,
    group: "Gateway IA",
    hint: "Chaves dos provedores",
  },
  {
    id: "queue",
    label: "Fila",
    icon: RefreshCw,
    group: "Gateway IA",
    hint: "Ordem de rotação + teste",
  },
  {
    id: "smart_routing",
    label: "Smart Routing",
    icon: Target,
    group: "Gateway IA",
    hint: "Melhor modelo por tarefa",
  },
  {
    id: "n8n",
    label: "Conexão n8n",
    icon: PlugZap,
    group: "Gateway IA",
    hint: "URL, token e exemplos",
  },
  {
    id: "executor",
    label: "Executor",
    icon: MonitorPlay,
    group: "Automação",
    hint: "Tarefas no navegador",
  },
  {
    id: "missions",
    label: "Missões",
    icon: Rocket,
    group: "Automação",
    hint: "Objetivos em etapas",
  },
  { id: "nexus_bolt", label: "Nexus Bolt", icon: Zap, group: "Automação", hint: "Ações rápidas" },
  {
    id: "dev_engine",
    label: "Motor de desenvolvimento",
    icon: Code2,
    group: "Automação",
    hint: "Arquitetura, revisão, correção, testes e docs",
  },
  {
    id: "flows_guide",
    label: "Fluxos n8n",
    icon: Workflow,
    group: "Automação",
    hint: "Modelos prontos",
  },
  {
    id: "build",
    label: "Criar site ou sistema",
    icon: Hammer,
    group: "Criação",
    hint: "Planejamento, criação e histórico de projetos",
  },
  {
    id: "design_studio",
    label: "Design Studio",
    icon: Palette,
    group: "Criação",
    hint: "Artes e catálogos",
  },
  {
    id: "media_queue",
    label: "Imagem & Vídeo",
    icon: ImageIcon,
    group: "Criação",
    hint: "Geração de mídia",
  },
  { id: "voice_queue", label: "Voz", icon: Mic, group: "Criação", hint: "Narração e clone de voz" },
  { id: "mesh3d", label: "Gerador 3D", icon: Package, group: "Criação", hint: "Foto → modelo 3D" },
  { id: "film_studio", label: "Filmes em código", icon: Clapperboard, group: "Criação", hint: "Estilo + tema → vídeo" },
  {
    id: "security",
    label: "Segurança",
    icon: ShieldCheck,
    group: "Sistema",
    hint: "2FA, convites e registro",
  },
  {
    id: "security_lab",
    label: "Security Lab",
    icon: Bug,
    group: "Sistema",
    hint: "Auditoria e pentest dos seus projetos",
  },
  {
    id: "system",
    label: "Sistema",
    icon: Settings,
    group: "Sistema",
    hint: "Configurações gerais",
  },
];

export const FUNCTION_GROUPS = Array.from(new Set(FUNCTIONS.map((f) => f.group)));
