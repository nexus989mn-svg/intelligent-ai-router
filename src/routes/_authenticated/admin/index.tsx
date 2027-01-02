import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Suspense, lazy, useEffect, useMemo, useState, type ComponentType } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Logo } from "@/components/nexus/Logo";
import { StatusBadge } from "@/components/nexus/StatusBadge";
import { toast } from "sonner";
import {
  BarChart3,
  KeyRound,
  Bot,
  RefreshCw,
  FileText,
  Activity,
  PlugZap,
  Settings,
  MessageSquare,
  LogOut,
  Menu,
  ArrowLeft,
  Calendar,
  Clock3,
  Globe,
  MapPin,
  CircleCheck,
  TriangleAlert,
  CircleX,
  Gauge,
  Brain,
  Plus,
  Pencil,
  Save,
  Trash2,
  BadgeCheck,
  ArrowUp,
  ArrowDown,
  Download,
  ClipboardCopy,
  Package,
  Lock,
  Unlock,
  FlaskConical,
  X,
  Tag,
  CircleDot,
  Circle,
  MonitorPlay,
  Rocket,
  Target,
  Sparkles,
  Zap,
  Image as ImageIcon,
  Mic,
  Palette,
  Workflow,
  ShieldCheck,
  BookOpenCheck,
  Loader2,
} from "lucide-react";
import { NexoMascot } from "@/components/nexus/NexoMascot";
import { NexusBackdrop } from "@/components/nexus/NexusBackdrop";
import {
  DashboardView,
  LogsView,
  MonitoringView,
} from "@/components/nexus/functions/OverviewViews";
import {
  EmptyState,
  Meter,
  Panel,
  StatTile,
  StatusDot,
  ms,
  providerTone,
} from "@/components/nexus/ui-kit";
import { FUNCTIONS, FUNCTION_GROUPS, sectionsFor, type SectionId } from "@/components/nexus/functions-nav";
import { myAccess } from "@/lib/nexus/members.functions";
import { QuickTestCard } from "@/components/nexus/QuickTestCard";
// Painéis pesados carregam só quando a aba é aberta (o 3D/three.js não pesa no resto).
const MemberViews = () => import("@/components/nexus/member/MemberViews");
const MemberDashboard = lazy(() => MemberViews().then((m) => ({ default: m.MemberDashboard })));
const MemberMonitoring = lazy(() => MemberViews().then((m) => ({ default: m.MemberMonitoring })));
const MemberLogs = lazy(() => MemberViews().then((m) => ({ default: m.MemberLogs })));
const MemberProviders = lazy(() => MemberViews().then((m) => ({ default: m.MemberProviders })));
const MemberQueue = lazy(() => MemberViews().then((m) => ({ default: m.MemberQueue })));
const MemberApi = lazy(() => MemberViews().then((m) => ({ default: m.MemberApi })));
const MemberSkills = lazy(() => MemberViews().then((m) => ({ default: m.MemberSkills })));
const KeysSection = lazy(() => import("@/components/nexus/AccountPanel").then((m) => ({ default: m.KeysSection })));
const MembersPanel = lazy(() => import("@/components/nexus/MembersPanel").then((m) => ({ default: m.MembersPanel })));
const AccountPanel = lazy(() => import("@/components/nexus/AccountPanel").then((m) => ({ default: m.AccountPanel })));
const ExecutorPanel = lazy(() =>
  import("@/components/nexus/ExecutorPanel").then((m) => ({ default: m.ExecutorPanel })),
);
const NexusBoltPanel = lazy(() =>
  import("@/components/nexus/NexusBoltPanel").then((m) => ({ default: m.NexusBoltPanel })),
);
const SmartRoutingPanel = lazy(() =>
  import("@/components/nexus/SmartRoutingPanel").then((m) => ({ default: m.SmartRoutingPanel })),
);
const MediaQueuePanel = lazy(() =>
  import("@/components/nexus/MediaQueuePanel").then((m) => ({ default: m.MediaQueuePanel })),
);
const VoicePanel = lazy(() =>
  import("@/components/nexus/VoicePanel").then((m) => ({ default: m.VoicePanel })),
);
const Mesh3DPanel = lazy(() =>
  import("@/components/nexus/Mesh3DPanel").then((m) => ({ default: m.Mesh3DPanel })),
);
const KnowledgePanel = lazy(() =>
  import("@/components/nexus/KnowledgePanel").then((m) => ({ default: m.KnowledgePanel })),
);
const FilmPanel = lazy(() =>
  import("@/components/nexus/FilmPanel").then((m) => ({ default: m.FilmPanel })),
);
const VideoAgentPanel = lazy(() =>
  import("@/components/nexus/VideoAgentPanel").then((m) => ({ default: m.VideoAgentPanel })),
);
const ImageAgentPanel = lazy(() =>
  import("@/components/nexus/ImageAgentPanel").then((m) => ({ default: m.ImageAgentPanel })),
);
const KaggleRobotPanel = lazy(() =>
  import("@/components/nexus/KaggleRobotPanel").then((m) => ({ default: m.KaggleRobotPanel })),
);
const DesignStudioPanel = lazy(() =>
  import("@/components/nexus/DesignStudioPanel").then((m) => ({ default: m.DesignStudioPanel })),
);
const FlowsGuidePanel = lazy(() =>
  import("@/components/nexus/FlowsGuidePanel").then((m) => ({ default: m.FlowsGuidePanel })),
);
const SecurityPanel = lazy(() =>
  import("@/components/nexus/SecurityPanel").then((m) => ({ default: m.SecurityPanel })),
);
const BotsHub = lazy(() =>
  import("@/components/nexus/bots/BotsHub").then((m) => ({ default: m.BotsHub })),
);
const AiCenterPanel = lazy(() =>
  import("@/components/nexus/AiCenterPanel").then((m) => ({ default: m.AiCenterPanel })),
);
const ApiPanel = lazy(() => import("@/components/nexus/ApiPanel").then((m) => ({ default: m.ApiPanel })));
const PuterTeamPanel = lazy(() =>
  import("@/components/nexus/PuterTeamPanel").then((m) => ({ default: m.PuterTeamPanel })),
);
const BuildPanel = lazy(() =>
  import("@/components/nexus/BuildPanel").then((m) => ({ default: m.BuildPanel })),
);
const DevEnginePanel = lazy(() =>
  import("@/components/nexus/DevEnginePanel").then((m) => ({ default: m.DevEnginePanel })),
);
const SecurityLabPanel = lazy(() =>
  import("@/components/nexus/SecurityLabPanel").then((m) => ({ default: m.SecurityLabPanel })),
);
const NovidadesPanel = lazy(() =>
  import("@/components/nexus/NovidadesPanel").then((m) => ({ default: m.NovidadesPanel })),
);
const SkillsPanel = lazy(() =>
  import("@/components/nexus/SkillsPanel").then((m) => ({ default: m.SkillsPanel })),
);
import {
  adminGetStats,
  adminListProviders,
  adminListLogs,
  adminToggleProvider,
  adminTestProvider,
  adminTestAllProviders,
  adminReorderProvider,
  adminDeleteProvider,
  adminCreateProvider,
  adminUpdateProvider,
  adminGetGatewayConfig,
  adminGetSecretsStatus,
  adminClearLogs,
} from "@/lib/nexus/admin.functions";
import {
  missionsList,
  missionsCreate,
  missionsGet,
  missionsDelete,
  learningStats,
} from "@/lib/nexus/missions.functions";

export const Route = createFileRoute("/_authenticated/admin/")({
  head: () => ({
    meta: [
      { title: "Operações — Nexus IA" },
      {
        name: "description",
        content: "Gerencie provedores, filas, agendamentos e criações Nexus IA.",
      },
      { property: "og:title", content: "Operações — Nexus IA" },
      {
        property: "og:description",
        content: "Central de provedores, Executor, Designer e registros Nexus IA.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminApp,
});

type IconCmp = ComponentType<{ className?: string; strokeWidth?: number | string }>;

const NX_ICON = "size-[20px] text-primary opacity-90 shrink-0";
const NX_ICON_SM = "size-[16px] text-primary opacity-90 shrink-0";

// V42.1: se a checagem nova falhar por qualquer motivo, o ADMIN nunca fica trancado do lado de fora.
async function accessOrAdmin(fn: () => Promise<any>, userId: string) {
  const acc = await fn().catch((e: any) => {
    console.error("[Nexus] myAccess falhou:", e?.message ?? e);
    return null;
  });
  if (acc?.hasAccess) return acc;
  const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" } as any);
  if (isAdmin) return { isAdmin: true, hasAccess: true, features: ["chat", "build", "api", "biblioteca", "mesh3d", "security_lab", "media", "film", "design", "agents"], member: null };
  return acc;
}

function Ico({ as: As, className }: { as: IconCmp; className?: string }) {
  return <As className={className ?? NX_ICON} strokeWidth={1.75} />;
}

// As funções vêm da lista compartilhada com o chat (o chat é o app principal).
const SECTIONS = FUNCTIONS;
const SECTION_GROUPS = FUNCTION_GROUPS;

function useLiveClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return {
    now,
    tz,
    date: now.toLocaleDateString("pt-BR"),
    time: now.toLocaleTimeString("pt-BR", { hour12: false }),
  };
}

function AdminApp() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  // V42: admin vê todas as funções; membro só as liberadas (+ Minha conta)
  const [access, setAccess] = useState<{ isAdmin: boolean; features: string[] } | null>(null);
  // V44: membro vê as telas do painel DELE nas mesmas abas (dados só dele)
  const member = access ? !access.isAdmin : false;
  const accessFn = useServerFn(myAccess);
  const [userName, setUserName] = useState<string>("Admin");
  const [section, setSection] = useState<SectionId>(() => {
    if (typeof window === "undefined") return "dashboard";
    const h = window.location.hash.slice(1) as SectionId;
    return SECTIONS.some((s) => s.id === h) ? h : "dashboard";
  });
  const [drawer, setDrawer] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) {
        navigate({ to: "/auth" });
        return;
      }
      const acc = await accessOrAdmin(() => accessFn(), u.user.id);
      const ok = Boolean(acc?.hasAccess);
      setAccess(acc ? { isAdmin: acc.isAdmin, features: acc.features } : null);
      setAllowed(ok);
      setUserName(u.user.email?.split("@")[0] ?? "Admin");
      if (!ok) navigate({ to: "/" });
      else if (acc) {
        const vis = sectionsFor(acc);
        setSection((cur) => (vis.some((v) => v.id === cur) ? cur : (vis.find((v) => v.id === "build") ?? vis[0])!.id));
      }
    })();
  }, [navigate]);

  const go = (id: SectionId) => {
    setSection(id);
    setDrawer(false);
    try {
      history.replaceState(null, "", `#${id}`);
    } catch {
      /* sem history */
    }
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  };

  if (allowed === null) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <NexoMascot size={88} state="thinking" />
      </div>
    );
  }
  if (!allowed) return null;

  const visible = sectionsFor(access);
  const current = visible.find((s) => s.id === section) ?? visible[0] ?? SECTIONS[0]!;
  const groups = SECTION_GROUPS.filter((g) => visible.some((s) => s.group === g));

  const nav = (
    <nav className="flex flex-col gap-4" aria-label="Funções">
      {groups.map((g) => (
        <div key={g}>
          <p className="nx-eyebrow px-3">{g}</p>
          <div className="mt-1.5 flex flex-col gap-0.5">
            {visible.filter((s) => s.group === g).map((s) => (
              <button
                key={s.id}
                onClick={() => go(s.id)}
                aria-current={section === s.id ? "page" : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition ${
                  section === s.id
                    ? "bg-primary/15 text-primary shadow-[inset_2px_0_0_var(--color-primary)]"
                    : "text-foreground/80 hover:bg-white/[0.06] hover:text-foreground"
                }`}
              >
                <Ico as={s.icon} className={NX_ICON_SM} />
                <span>{s.label}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );

  const backToChat = (
    <Link
      to="/nexus"
      className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-3 py-2.5 text-sm font-semibold text-primary-foreground shadow-[0_8px_24px_-10px_var(--color-primary)]"
    >
      <ArrowLeft className="size-4" strokeWidth={2.2} /> Voltar ao chat
    </Link>
  );

  return (
    <div className="relative min-h-dvh overflow-x-clip lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      <NexusBackdrop intensity={0.75} offsetX={0.55} offsetY={-0.35} zoom={0.9} shade={0.62} />

      {/* menu de funções (computador) */}
      <aside className="sticky top-0 z-10 hidden h-dvh flex-col overflow-y-auto border-r border-white/[0.07] bg-[oklch(0.12_0.005_250/0.72)] p-4 backdrop-blur-xl lg:flex">
        <Link to="/nexus" className="mb-4 flex items-center gap-2 px-1">
          <NexoMascot size={30} compact />
          <span className="font-display text-base font-semibold">
            Nexus <span className="text-primary">IA</span>
          </span>
        </Link>
        {backToChat}
        <div className="mt-5">{nav}</div>
        <button
          onClick={async () => {
            await supabase.auth.signOut();
            navigate({ to: "/auth" });
          }}
          className="mt-auto inline-flex items-center gap-2 rounded-lg px-3 py-2 pt-6 text-xs text-muted-foreground hover:text-foreground"
        >
          <LogOut className="size-[14px]" strokeWidth={1.75} /> Sair
        </button>
      </aside>

      <div className="relative z-10 mx-auto flex w-full max-w-md flex-col px-4 pb-12 pt-3 md:max-w-3xl lg:max-w-6xl lg:px-8 lg:pt-6">
        <header className="sticky top-0 z-20 -mx-4 flex items-center gap-2 border-b border-white/[0.06] bg-[oklch(0.11_0.004_250/0.7)] px-4 py-2.5 backdrop-blur-xl lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:px-0 lg:py-0 lg:backdrop-blur-0">
          <Link
            to="/nexus"
            aria-label="Voltar ao chat"
            className="grid size-9 shrink-0 place-items-center rounded-lg border border-white/10 lg:hidden"
          >
            <ArrowLeft className="size-[18px] text-primary" />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="nx-eyebrow">{current.group}</p>
            <h1 className="flex min-w-0 items-center gap-2 font-display text-lg font-semibold lg:text-3xl">
              <Ico as={current.icon} className="size-5 text-primary lg:size-7" />
              <span className="truncate">{current.label}</span>
            </h1>
            <p className="hidden text-sm text-muted-foreground lg:block">{current.hint}</p>
          </div>
          <button
            onClick={() => setDrawer(true)}
            aria-label="Todas as funções"
            className="grid size-9 shrink-0 place-items-center rounded-lg border border-white/10 lg:hidden"
          >
            <Menu className="size-[18px] text-primary" strokeWidth={1.75} />
          </button>
        </header>

        <main className="mt-5 min-w-0 nx-rise" key={section}>
          <Suspense
            fallback={
              <div className="grid place-items-center py-20">
                <NexoMascot size={64} state="thinking" />
              </div>
            }
          >
            {current.id !== section ? null : section === "members" ? <MembersPanel /> : section === "account" ? <AccountPanel /> : null}
            {current.id === section && section === "novidades" && <NovidadesPanel onOpen={go} />}
            {current.id === section && section === "dashboard" && (member ? <MemberDashboard /> : <DashboardView />)}
            {current.id === section && section === "credentials" && (member ? <KeysSection /> : <CredentialsSection />)}
            {current.id === section && section === "providers" && (member ? <MemberProviders /> : <ProvidersSection />)}
            {current.id === section && section === "queue" && (member ? <MemberQueue /> : <QueueSection />)}
            {current.id === section && section === "logs" && (member ? <MemberLogs /> : <LogsView />)}
            {current.id === section && section === "monitoring" && (member ? <MemberMonitoring /> : <MonitoringView />)}
            {current.id === section && section === "n8n" && <N8nSection />}
            {current.id === section && section === "executor" && <ExecutorPanel />}
            {current.id === section && section === "missions" && <MissionsSection />}
            {current.id === section && section === "skills" && (member ? <MemberSkills /> : <SkillsPanel />)}
            {current.id === section && section === "knowledge" && <KnowledgePanel />}
            {current.id === section && section === "agents" && <BotsHub kind="agent" isAdmin={!member} />}
            {current.id === section && section === "ai_os" && <BotsHub kind="aios" isAdmin={!member} />}
            {current.id === section && section === "nexus_bolt" && <NexusBoltPanel />}
            {current.id === section && section === "smart_routing" && <SmartRoutingPanel />}
            {current.id === section && section === "media_queue" && <MediaQueuePanel />}
            {current.id === section && section === "voice_queue" && <VoicePanel />}
            {current.id === section && section === "mesh3d" && <Mesh3DPanel />}
            {current.id === section && section === "film_studio" && <FilmPanel />}
            {current.id === section && section === "video_agent" && <VideoAgentPanel />}
            {current.id === section && section === "image_agent" && <ImageAgentPanel />}
            {current.id === section && section === "kaggle_robot" && <KaggleRobotPanel />}
            {current.id === section && section === "design_studio" && <DesignStudioPanel />}
            {current.id === section && section === "flows_guide" && <FlowsGuidePanel />}
            {current.id === section && section === "security" && <SecurityPanel />}
            {current.id === section && section === "ai_center" && <AiCenterPanel />}
            {current.id === section && section === "security_lab" && <SecurityLabPanel />}
            {current.id === section && section === "dev_engine" && <DevEnginePanel />}
            {current.id === section && section === "build" && <BuildPanel />}
            {current.id === section && section === "api_hub" && (member ? <MemberApi /> : <ApiPanel />)}
            {current.id === section && section === "puter_team" && <PuterTeamPanel />}
            {current.id === section && section === "system" && <SystemSection />}
          </Suspense>
        </main>
      </div>

      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" onClick={() => setDrawer(false)}>
          <div className="absolute inset-0 bg-black/60" />
          <aside
            className="absolute inset-y-0 right-0 flex w-[84%] max-w-[300px] flex-col overflow-y-auto border-l border-white/10 bg-[oklch(0.13_0.005_250)] p-4"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Funções"
          >
            <div className="mb-4 flex items-center justify-between">
              <Logo />
              <button
                onClick={() => setDrawer(false)}
                className="text-muted-foreground"
                aria-label="Fechar"
              >
                <X className="size-[18px]" strokeWidth={1.75} />
              </button>
            </div>
            {backToChat}
            <div className="mt-5">{nav}</div>
          </aside>
        </div>
      )}
    </div>
  );
}

/* ============================ DASHBOARD ============================ */

function Card({ label, value, icon: IconC }: { label: string; value: string; icon?: IconCmp }) {
  return <StatTile icon={(IconC ?? Activity) as any} label={label} value={value} />;
}

/* ============================ CREDENCIAIS ============================ */

function CredentialsSection() {
  const list = useServerFn(adminListProviders);
  const status = useServerFn(adminGetSecretsStatus);
  const update = useServerFn(adminUpdateProvider);
  const create = useServerFn(adminCreateProvider);
  const del = useServerFn(adminDeleteProvider);
  const test = useServerFn(adminTestProvider);
  const qc = useQueryClient();

  const { data: providers } = useQuery({ queryKey: ["cred-providers"], queryFn: () => list() });
  const { data: keyStatus } = useQuery({ queryKey: ["cred-secrets"], queryFn: () => status() });

  const refresh = () => qc.invalidateQueries({ queryKey: ["cred-providers"] });

  const mUpdate = useMutation({
    mutationFn: (v: any) => update({ data: v }),
    onSuccess: () => {
      toast.success("Salvo");
      refresh();
    },
    onError: (e: any) => toast.error(e.message),
  });
  const mDel = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => {
      toast.success("Removido");
      refresh();
    },
  });
  const mTest = useMutation({
    mutationFn: (id: string) => test({ data: { id } }),
    onSuccess: (r: any) => {
      r.ok ? toast.success("Conexão OK") : toast.error(r.message);
      refresh();
    },
  });
  const mCreate = useMutation({
    mutationFn: (v: any) => create({ data: v }),
    onSuccess: () => {
      toast.success("Provedor criado");
      refresh();
      setShowNew(false);
    },
    onError: (e: any) => toast.error(e.message),
  });

  const [showNew, setShowNew] = useState(false);
  const all = (providers ?? []) as any[];
  const withKey = all.filter((p) => keyStatus?.[p.id]).length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatTile icon={KeyRound} label="Total" value={all.length} />
        <StatTile icon={Unlock} label="Com chave" value={withKey} tone="ok" />
        <StatTile
          icon={Lock}
          label="Sem chave"
          value={all.length - withKey}
          tone={all.length - withKey ? "warn" : "default"}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-xs text-muted-foreground">
          Endpoint, modelo padrão e nome do secret de cada provedor. A chave fica guardada nos
          Secrets do Lovable — aqui só aparece se ela existe.
        </p>
        <button
          onClick={() => setShowNew((v) => !v)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
        >
          {showNew ? (
            <X className="size-[14px]" strokeWidth={1.75} />
          ) : (
            <Plus className="size-[14px] text-primary" strokeWidth={1.75} />
          )}
          {showNew ? "Cancelar" : "Adicionar provedor"}
        </button>
      </div>

      {showNew && <NewProviderForm onSave={(v) => mCreate.mutate(v)} pending={mCreate.isPending} />}

      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {(providers ?? []).map((p: any) => (
          <CredentialCard
            key={p.id}
            p={p}
            hasKey={!!keyStatus?.[p.id]}
            onSave={(patch) => mUpdate.mutate({ id: p.id, ...patch })}
            onDelete={() => {
              if (confirm(`Remover ${p.name}?`)) mDel.mutate(p.id);
            }}
            onTest={() => mTest.mutate(p.id)}
            testing={mTest.isPending}
          />
        ))}
      </ul>
    </div>
  );
}

function CredentialCard({
  p,
  hasKey,
  onSave,
  onDelete,
  onTest,
  testing,
}: {
  p: any;
  hasKey: boolean;
  onSave: (patch: any) => void;
  onDelete: () => void;
  onTest: () => void;
  testing: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(p.name);
  const [secretName, setSecretName] = useState(p.secret_name);
  const [baseUrl, setBaseUrl] = useState(p.base_url);
  const [model, setModel] = useState(p.default_model ?? "");

  useEffect(() => {
    setName(p.name);
    setSecretName(p.secret_name);
    setBaseUrl(p.base_url);
    setModel(p.default_model ?? "");
  }, [p.id]);

  return (
    <li className={`nx-card p-4 ${open ? "md:col-span-2 xl:col-span-3" : ""}`}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 truncate text-sm font-semibold">
            <StatusDot tone={providerTone(p.status, p.enabled)} />
            <span className="truncate">{p.name}</span>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-normal ${hasKey ? "bg-[oklch(0.74_0.17_150/0.12)] text-[oklch(0.8_0.16_150)]" : "bg-[var(--color-warning)]/10 text-[var(--color-warning)]"}`}
            >
              {hasKey ? "chave ok" : "sem chave"}
            </span>
          </p>
          <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">
            {(() => {
              try {
                return new URL(p.base_url).host;
              } catch {
                return p.base_url;
              }
            })()}
          </p>
          <p className="flex items-center gap-1.5 truncate font-mono text-[11px] text-muted-foreground">
            {hasKey ? (
              <Unlock className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
            ) : (
              <Lock className="size-[12px] text-muted-foreground" strokeWidth={1.75} />
            )}
            <span className="truncate">{p.secret_name}</span>
          </p>
        </div>
        <button
          onClick={() => setOpen((v) => !v)}
          aria-label="Editar"
          className="grid size-8 shrink-0 place-items-center rounded-md border border-border"
        >
          {open ? (
            <X className="size-[14px]" strokeWidth={1.75} />
          ) : (
            <Pencil className="size-[14px] text-primary opacity-90" strokeWidth={1.75} />
          )}
        </button>
      </div>
      <p className="mt-2 border-t border-white/[0.06] pt-2 text-[11px] text-muted-foreground">
        Última validação: {p.last_used_at ? new Date(p.last_used_at).toLocaleString("pt-BR") : "—"}
      </p>
      {open && (
        <div className="mt-3 grid gap-2 md:grid-cols-2">
          <Field label="Nome" value={name} onChange={setName} />
          <Field label="Nome do secret" value={secretName} onChange={setSecretName} mono />
          <Field label="Endpoint" value={baseUrl} onChange={setBaseUrl} mono />
          <Field label="Modelo padrão" value={model} onChange={setModel} mono />
          <div className="flex flex-wrap gap-2 pt-1 md:col-span-2">
            <button
              onClick={() =>
                onSave({
                  name,
                  secret_name: secretName,
                  base_url: baseUrl,
                  default_model: model || null,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
            >
              <Save className="size-[12px]" strokeWidth={2} />
              Salvar
            </button>
            <button
              onClick={onTest}
              disabled={testing}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs disabled:opacity-50"
            >
              <BadgeCheck className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
              {testing ? "…" : "Validar"}
            </button>
            <button
              onClick={onDelete}
              className="ml-auto inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs text-destructive"
            >
              <Trash2 className="size-[12px]" strokeWidth={1.75} />
              Remover
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function Field({
  label,
  value,
  onChange,
  mono = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  mono?: boolean;
}) {
  return (
    <label className="block">
      <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`mt-1 w-full rounded-lg border border-white/[0.08] bg-black/30 px-3 py-2 text-sm outline-none transition focus:border-primary/50 ${mono ? "font-mono text-xs" : ""}`}
      />
    </label>
  );
}

function NewProviderForm({ onSave, pending }: { onSave: (v: any) => void; pending: boolean }) {
  const [slug, setSlug] = useState("");
  const [name, setName] = useState("");
  const [secretName, setSecretName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  return (
    <div className="nx-card grid gap-2 p-4 md:grid-cols-2">
      <p className="text-sm font-semibold md:col-span-2">Novo provedor</p>
      <Field label="Slug" value={slug} onChange={setSlug} mono />
      <Field label="Nome" value={name} onChange={setName} />
      <Field label="Nome do secret (env)" value={secretName} onChange={setSecretName} mono />
      <Field label="Endpoint base" value={baseUrl} onChange={setBaseUrl} mono />
      <Field label="Modelo padrão (opcional)" value={model} onChange={setModel} mono />
      <button
        disabled={pending || !slug || !name || !secretName || !baseUrl}
        onClick={() =>
          onSave({
            slug,
            name,
            secret_name: secretName,
            base_url: baseUrl,
            default_model: model || undefined,
          })
        }
        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50 md:col-span-2"
      >
        <Plus className="size-[14px]" strokeWidth={2} />
        Criar
      </button>
    </div>
  );
}

/* ============================ PROVEDORES ============================ */

function ProvidersSection() {
  const list = useServerFn(adminListProviders);
  const toggle = useServerFn(adminToggleProvider);
  const test = useServerFn(adminTestProvider);
  const reorder = useServerFn(adminReorderProvider);
  const { data, refetch } = useQuery({
    queryKey: ["prov-list"],
    queryFn: () => list(),
    refetchInterval: 10_000,
  });

  const mToggle = useMutation({
    mutationFn: (v: any) => toggle({ data: v }),
    onSuccess: () => refetch(),
  });
  const mTest = useMutation({
    mutationFn: (id: string) => test({ data: { id } }),
    onSuccess: (r: any) => {
      r.ok ? toast.success(`OK · ${r.picked_model ?? ""}`) : toast.error(r.message);
      refetch();
    },
  });
  const mMove = useMutation({
    mutationFn: (v: any) => reorder({ data: v }),
    onSuccess: () => refetch(),
  });

  const rows = (data ?? []) as any[];
  const [filter, setFilter] = useState<"all" | "on" | "off" | "problem">("all");
  const shown = rows.filter((p) =>
    filter === "on"
      ? p.enabled
      : filter === "off"
        ? !p.enabled
        : filter === "problem"
          ? p.enabled && p.status !== "active"
          : true,
  );
  const activeCount = rows.filter((p) => p.enabled && p.status === "active").length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Bot} label="Cadastrados" value={rows.length} />
        <StatTile icon={CircleCheck} label="Respondendo" value={activeCount} tone="ok" />
        <StatTile
          icon={TriangleAlert}
          label="Com problema"
          value={rows.filter((p) => p.enabled && p.status !== "active").length}
          tone="warn"
        />
        <StatTile icon={Circle} label="Desligados" value={rows.filter((p) => !p.enabled).length} />
      </div>
      <div
        className="flex w-fit gap-1 rounded-xl border border-white/10 bg-black/20 p-1 text-xs"
        role="group"
        aria-label="Filtro"
      >
        {(
          [
            ["all", "Todos"],
            ["on", "Ligados"],
            ["problem", "Com problema"],
            ["off", "Desligados"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setFilter(id)}
            className={`rounded-lg px-3 py-1.5 ${filter === id ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {shown.map((p: any) => {
          const total = (p.success_count ?? 0) + (p.error_count ?? 0);
          const rate = total ? Math.round(((p.success_count ?? 0) / total) * 100) : null;
          return (
            <li key={p.id} className={`nx-card flex flex-col p-4 ${p.enabled ? "" : "opacity-60"}`}>
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-primary/25 bg-primary/10 font-display text-sm font-bold text-primary">
                  #{p.queue_position}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 truncate text-sm font-semibold">
                    <StatusDot
                      tone={providerTone(p.status, p.enabled)}
                      pulse={p.enabled && p.status === "active"}
                    />
                    <span className="truncate">{p.name}</span>
                  </p>
                  <p className="truncate font-mono text-[11px] text-muted-foreground">
                    {p.default_model ?? "modelo automático"}
                  </p>
                </div>
                <StatusBadge status={p.status} />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
                <div>
                  <p className="text-muted-foreground">Tempo</p>
                  <p className="font-semibold tabular-nums">{ms(p.avg_response_ms)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Chamadas</p>
                  <p className="font-semibold tabular-nums">
                    {(p.request_count ?? 0).toLocaleString("pt-BR")}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Sucesso</p>
                  <p className="font-semibold tabular-nums">{rate == null ? "—" : `${rate}%`}</p>
                </div>
              </div>
              <div className="mt-2">
                <Meter
                  value={rate ?? 0}
                  tone={rate == null ? "default" : rate >= 80 ? "ok" : rate >= 50 ? "warn" : "bad"}
                />
              </div>
              {p.last_error ? (
                <p
                  className="mt-2 line-clamp-2 break-all text-[10.5px] text-destructive/90"
                  title={p.last_error}
                >
                  {p.last_error}
                </p>
              ) : null}
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                <button
                  onClick={() => mToggle.mutate({ id: p.id, enabled: !p.enabled })}
                  role="switch"
                  aria-checked={p.enabled}
                  className={`inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs ${p.enabled ? "bg-primary/15 text-primary" : "border border-white/10 text-muted-foreground"}`}
                >
                  <span
                    className={`relative h-4 w-7 rounded-full transition ${p.enabled ? "bg-primary" : "bg-white/15"}`}
                  >
                    <span
                      className={`absolute top-0.5 size-3 rounded-full bg-background transition ${p.enabled ? "left-3.5" : "left-0.5"}`}
                    />
                  </span>
                  {p.enabled ? "Ligado" : "Desligado"}
                </button>
                <button
                  onClick={() => mTest.mutate(p.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs hover:bg-white/5"
                >
                  <FlaskConical className="size-[12px] text-primary" strokeWidth={1.75} />
                  Testar
                </button>
                <span className="ml-auto flex gap-1">
                  <button
                    onClick={() => mMove.mutate({ id: p.id, direction: "up" })}
                    aria-label={`Subir ${p.name} na fila`}
                    className="grid size-8 place-items-center rounded-lg border border-white/10 hover:bg-white/5"
                  >
                    <ArrowUp className="size-[13px] text-primary" strokeWidth={1.75} />
                  </button>
                  <button
                    onClick={() => mMove.mutate({ id: p.id, direction: "down" })}
                    aria-label={`Descer ${p.name} na fila`}
                    className="grid size-8 place-items-center rounded-lg border border-white/10 hover:bg-white/5"
                  >
                    <ArrowDown className="size-[13px] text-primary" strokeWidth={1.75} />
                  </button>
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      {!shown.length ? <EmptyState icon={Bot} title="Nenhum provedor neste filtro" /> : null}
    </div>
  );
}

/* ============================ FILA ============================ */

function QueueSection() {
  const list = useServerFn(adminListProviders);
  const { data } = useQuery({
    queryKey: ["queue-list"],
    queryFn: () => list(),
    refetchInterval: 5000,
  });
  const active = (data ?? []).filter((p: any) => p.enabled);
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
      <div className="xl:order-2">
        <QuickTestCard />
      </div>
      <Panel title="Ordem de rotação" icon={RefreshCw} className="xl:order-1">
        <p className="-mt-1 mb-3 text-xs text-muted-foreground">
          A Nexus tenta de cima para baixo. Se um falhar, o próximo responde. Para mudar a ordem,
          use as setas em Funções → Provedores.
        </p>
        <ol className="relative space-y-2 before:absolute before:bottom-4 before:left-[17px] before:top-4 before:w-px before:bg-gradient-to-b before:from-primary/60 before:to-transparent">
          {active.map((p: any, i: number) => (
            <li
              key={p.id}
              className="relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-white/[0.07] bg-black/25 p-3"
            >
              <span
                className={`relative z-10 grid size-9 shrink-0 place-items-center rounded-full font-display text-sm font-bold ${i === 0 ? "bg-primary text-primary-foreground shadow-[0_0_18px_var(--color-primary)]" : "border border-primary/30 bg-background text-primary"}`}
              >
                {i + 1}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{p.name}</p>
                <p className="truncate font-mono text-[11px] text-muted-foreground">
                  {p.default_model ?? "—"}
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-muted-foreground">
                  <Gauge className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
                  <span>{p.avg_response_ms}ms</span>
                  <span className="opacity-50">·</span>
                  <Clock3 className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
                  <span className="truncate">
                    {p.last_used_at ? new Date(p.last_used_at).toLocaleString("pt-BR") : "—"}
                  </span>
                </p>
              </div>
              <StatusBadge status={p.status} />
            </li>
          ))}
          {active.length === 0 && (
            <EmptyState icon={RefreshCw} title="Nenhum provedor ativo na fila" />
          )}
        </ol>
      </Panel>
    </div>
  );
}

/* ============================ LOGS ============================ */

/* ============================ MONITORAMENTO ============================ */

/* ============================ N8N ============================ */

function N8nSection() {
  const get = useServerFn(adminGetGatewayConfig);
  const { data } = useQuery({ queryKey: ["gw-config"], queryFn: () => get() });
  const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
  const endpoint = `${baseUrl}/api/public/v1/chat/completions`;
  const boltBase = `${baseUrl}/api/public/v1`;
  const boltModels = `${baseUrl}/api/public/v1/models`;
  const token = data?.token ?? "";
  const auth = token
    ? `Authorization: Bearer ${token}`
    : "Authorization: Bearer <NEXUS_GATEWAY_TOKEN>";
  const boltTokenDisplay = token || "<NEXUS_GATEWAY_TOKEN>";

  const example = `POST ${endpoint}
${auth}
Content-Type: application/json

{
  "model": "nexus-auto",
  "messages": [
    { "role": "user", "content": "Teste" }
  ]
}`;

  function copy(text: string, label = "Copiado") {
    navigator.clipboard.writeText(text).then(() => toast.success(label));
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2 [&>.nx-card]:p-4">
      <div className="nx-card p-3">
        <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
          <Globe className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
          Endpoint OpenAI-Compatible
        </p>
        <p className="mt-2 break-all font-mono text-xs">{endpoint}</p>
        <button
          onClick={() => copy(endpoint, "Endpoint copiado")}
          className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-border py-2 text-xs"
        >
          <ClipboardCopy className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
          Copiar endpoint
        </button>
      </div>

      <div className="nx-card p-3">
        <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
          <KeyRound className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
          Gateway Token
        </p>
        {data?.hasToken ? (
          <>
            <p className="mt-2 break-all font-mono text-xs">{auth}</p>
            <button
              onClick={() => copy(auth, "Header copiado")}
              className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-border py-2 text-xs"
            >
              <ClipboardCopy className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
              Copiar Authorization
            </button>
          </>
        ) : (
          <p className="mt-2 text-[11px] text-muted-foreground">
            Nenhum token configurado. O endpoint aceita qualquer requisição. Configure{" "}
            <span className="font-mono">NEXUS_GATEWAY_TOKEN</span> nos secrets para proteger.
          </p>
        )}
      </div>

      <div className="nx-card p-3">
        <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
          <PlugZap className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
          Exemplo n8n completo
        </p>
        <pre className="mt-2 max-h-64 overflow-auto rounded-md bg-background/50 p-2 font-mono text-[10.5px] leading-relaxed">
          {example}
        </pre>
        <button
          onClick={() => copy(example, "Exemplo copiado")}
          className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-primary py-2 text-xs font-semibold text-primary-foreground"
        >
          <ClipboardCopy className="size-[12px]" strokeWidth={2} />
          Copiar configuração completa
        </button>
      </div>

      <div className="nx-card p-3 text-xs leading-relaxed text-muted-foreground">
        <p className="text-foreground">Como usar no n8n</p>
        <ol className="mt-2 list-inside list-decimal space-y-1">
          <li>
            HTTP Request node, método <span className="font-mono">POST</span>.
          </li>
          <li>Cole o endpoint acima.</li>
          <li>
            Adicione o header <span className="font-mono">Authorization</span>.
          </li>
          <li>Body JSON no formato OpenAI Chat Completions.</li>
        </ol>
      </div>

      <div className="nx-card p-3">
        <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
          <Sparkles className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
          Bolt DIY — API compatível OpenAI
        </p>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Use a Nexus como provedor OpenAI dentro do Bolt DIY. O gateway escolhe o melhor modelo
          automaticamente.
        </p>

        <div className="mt-3 space-y-2 text-[11px]">
          <KV label="Provider" value="OpenAI (Custom / Compatible)" />
          <KV
            label="Base URL"
            value={boltBase}
            mono
            onCopy={() => copy(boltBase, "Base URL copiada")}
          />
          <KV
            label="Models URL"
            value={boltModels}
            mono
            onCopy={() => copy(boltModels, "Models URL copiada")}
          />
          <KV
            label="API Key"
            value={boltTokenDisplay}
            mono
            onCopy={() => copy(boltTokenDisplay, "Chave copiada")}
          />
          <KV
            label="Modelo padrão"
            value="nexus-auto"
            mono
            onCopy={() => copy("nexus-auto", "Modelo copiado")}
          />
        </div>

        <p className="mt-3 text-foreground text-xs">Passo a passo no Bolt DIY</p>
        <ol className="mt-1 list-inside list-decimal space-y-1 text-[11px] text-muted-foreground">
          <li>
            Abra <span className="font-mono">Settings → Providers</span> e ative{" "}
            <span className="font-mono">OpenAI Like</span> (ou OpenAI Custom).
          </li>
          <li>
            Em <span className="font-mono">Base URL</span> cole o valor acima ({boltBase}).
          </li>
          <li>
            Em <span className="font-mono">API Key</span> cole o token do gateway.
          </li>
          <li>
            No seletor de modelo escolha <span className="font-mono">nexus-auto</span> (ou qualquer
            modelo listado em <span className="font-mono">/models</span>).
          </li>
          <li>
            Salve. O Bolt vai chamar <span className="font-mono">{boltBase}/chat/completions</span>{" "}
            e <span className="font-mono">{boltBase}/models</span> automaticamente.
          </li>
        </ol>

        <button
          onClick={() =>
            copy(
              `Base URL: ${boltBase}\nAPI Key: ${boltTokenDisplay}\nModelo: nexus-auto`,
              "Config Bolt DIY copiada",
            )
          }
          className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-primary py-2 text-xs font-semibold text-primary-foreground"
        >
          <ClipboardCopy className="size-[12px]" strokeWidth={2} />
          Copiar configuração Bolt DIY
        </button>
      </div>
    </div>
  );
}

function KV({
  label,
  value,
  mono,
  onCopy,
}: {
  label: string;
  value: string;
  mono?: boolean;
  onCopy?: () => void;
}) {
  return (
    <div className="grid grid-cols-[80px_minmax(0,1fr)_auto] items-center gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span className={`truncate ${mono ? "font-mono" : ""}`}>{value}</span>
      {onCopy && (
        <button
          onClick={onCopy}
          aria-label={`Copiar ${label}`}
          className="grid size-6 place-items-center rounded border border-border"
        >
          <ClipboardCopy className="size-[10px] text-primary opacity-90" strokeWidth={1.75} />
        </button>
      )}
    </div>
  );
}

/* ============================ SISTEMA ============================ */

const NEXUS_VERSION = "2.0.0";

function SystemSection() {
  const getStats = useServerFn(adminGetStats);
  const { data } = useQuery({
    queryKey: ["sys-stats"],
    queryFn: () => getStats(),
    refetchInterval: 30_000,
  });

  const providers = data?.providers ?? [];
  let totalModels = 0,
    freeModels = 0,
    paidModels = 0;
  for (const p of providers as any[]) {
    const t = /(\d+)\s*modelos/i.exec(p.notes ?? "");
    const f = /(\d+)\s*gratuitos/i.exec(p.notes ?? "");
    if (t) totalModels += parseInt(t[1], 10);
    if (f) freeModels += parseInt(f[1], 10);
  }
  paidModels = Math.max(0, totalModels - freeModels);

  const lastUpdate = providers.reduce(
    (acc: string | null, p: any) => {
      if (!p.updated_at) return acc;
      if (!acc || new Date(p.updated_at) > new Date(acc)) return p.updated_at;
      return acc;
    },
    null as string | null,
  );

  const overallActive = !!(data?.activeCount && data.activeCount > 0);
  const overallEmpty = providers.length === 0;
  const StatusIcon = overallActive ? CircleCheck : overallEmpty ? CircleDot : CircleX;
  const statusLabel = overallActive
    ? "Operacional"
    : overallEmpty
      ? "Não configurado"
      : "Indisponível";
  const statusColor = overallActive
    ? "text-[oklch(0.85_0.17_145)]"
    : overallEmpty
      ? "text-muted-foreground"
      : "text-destructive";

  return (
    <div className="space-y-4">
      <div className="nx-card nx-scan relative overflow-hidden p-6 text-center">
        <div className="mx-auto flex w-fit items-center gap-4">
          <NexoMascot size={64} state={overallActive ? "idle" : "error"} />
          <div className="text-left">
            <p className="nx-eyebrow">Status geral</p>
            <p
              className={`mt-1 inline-flex items-center gap-2 font-display text-2xl font-semibold ${statusColor}`}
            >
              <StatusIcon className="size-6" strokeWidth={2} />
              {statusLabel}
            </p>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Card icon={Tag} label="Versão" value={NEXUS_VERSION} />
        <Card
          icon={Calendar}
          label="Atualizado"
          value={lastUpdate ? new Date(lastUpdate).toLocaleString("pt-BR") : "—"}
        />
        <Card icon={Bot} label="Provedores" value={String(providers.length)} />
        <Card icon={Brain} label="Modelos" value={String(totalModels)} />
        <Card icon={Package} label="Liberados" value={String(freeModels)} />
        <Card icon={Package} label="Bloqueados" value={String(paidModels)} />
      </div>
    </div>
  );
}

/* ============================ MISSÕES ============================ */

function MissionsSection() {
  const list = useServerFn(missionsList);
  const create = useServerFn(missionsCreate);
  const del = useServerFn(missionsDelete);
  const stats = useServerFn(learningStats);
  const qc = useQueryClient();

  const { data: missions } = useQuery({
    queryKey: ["nx-missions"],
    queryFn: () => list(),
    refetchInterval: 15_000,
  });
  const { data: learning } = useQuery({
    queryKey: ["nx-learning"],
    queryFn: () => stats(),
    refetchInterval: 30_000,
  });

  const [objective, setObjective] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const mCreate = useMutation({
    mutationFn: (v: { objective: string }) => create({ data: v }),
    onSuccess: (r: any) => {
      toast.success(`Missão criada (${r.steps} etapas)`);
      setObjective("");
      qc.invalidateQueries({ queryKey: ["nx-missions"] });
    },
    onError: (e: any) => toast.error(e.message),
  });
  const mDel = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => {
      toast.success("Missão removida");
      setOpenId(null);
      qc.invalidateQueries({ queryKey: ["nx-missions"] });
    },
  });

  const totalRecords = learning?.records ?? 0;
  const ranked = learning?.stats ?? [];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
      <div className="nx-card p-4 lg:col-span-2">
        <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
          <Target className={NX_ICON_SM} strokeWidth={1.75} />
          Nova missão
        </p>
        <textarea
          value={objective}
          onChange={(e) => setObjective(e.target.value)}
          placeholder="Descreva o objetivo. Ex: criar um logo minimalista em amarelo para a Nexus."
          className="mt-2 h-24 w-full resize-none rounded-xl border border-white/10 bg-black/30 p-3 text-sm outline-none focus:border-primary/60"
        />
        <button
          onClick={() => objective.trim() && mCreate.mutate({ objective: objective.trim() })}
          disabled={mCreate.isPending || !objective.trim()}
          className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          <Sparkles className="size-[16px]" strokeWidth={2} />
          {mCreate.isPending ? "Planejando…" : "Planejar missão"}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:col-span-2 lg:grid-cols-4">
        <Card icon={Rocket} label="Missões" value={String(missions?.length ?? 0)} />
        <Card icon={Brain} label="Aprendizado" value={String(totalRecords)} />
      </div>

      <div className="nx-card p-3">
        <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
          <FileText className={NX_ICON_SM} strokeWidth={1.75} />
          Missões recentes
        </p>
        {!missions?.length ? (
          <p className="mt-2 text-[11px] text-muted-foreground">Nenhuma missão ainda.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {missions.map((m: any) => (
              <li key={m.id} className="rounded-xl border border-white/[0.07] bg-black/25 p-3">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{m.objective}</p>
                    <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                      <CircleDot className="size-[10px] text-primary opacity-90" strokeWidth={2} />
                      {m.status}
                      <span className="opacity-50">·</span>
                      <Clock3 className="size-[10px]" strokeWidth={1.75} />
                      {new Date(m.created_at).toLocaleString("pt-BR")}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button
                      onClick={() => setOpenId(openId === m.id ? null : m.id)}
                      className="grid size-7 place-items-center rounded-md border border-border"
                      aria-label="Detalhes"
                    >
                      {openId === m.id ? (
                        <X className="size-[12px]" strokeWidth={1.75} />
                      ) : (
                        <Pencil
                          className="size-[12px] text-primary opacity-90"
                          strokeWidth={1.75}
                        />
                      )}
                    </button>
                    <button
                      onClick={() => confirm("Remover missão?") && mDel.mutate(m.id)}
                      className="grid size-7 place-items-center rounded-md text-destructive"
                      aria-label="Remover"
                    >
                      <Trash2 className="size-[12px]" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
                {openId === m.id && <MissionDetail id={m.id} />}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="nx-card p-3">
        <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
          <Gauge className={NX_ICON_SM} strokeWidth={1.75} />
          Ranking de aprendizado
        </p>
        {!ranked.length ? (
          <p className="mt-2 text-[11px] text-muted-foreground">
            Sem histórico ainda. O ranking aparece após chamadas reais.
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {ranked.slice(0, 8).map((s: any) => (
              <li
                key={s.tool}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-xs"
              >
                <span className="truncate font-mono">{s.tool}</span>
                <span className="tabular-nums text-muted-foreground">
                  {(s.successRate * 100).toFixed(0)}% · {Math.round(s.avgDurationMs)}ms · {s.total}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function MissionDetail({ id }: { id: string }) {
  const get = useServerFn(missionsGet);
  const { data } = useQuery({ queryKey: ["nx-mission", id], queryFn: () => get({ data: { id } }) });
  const steps = data?.steps ?? [];
  if (!data) return <p className="mt-2 text-[11px] text-muted-foreground">Carregando…</p>;
  return (
    <ol className="mt-2 space-y-1 border-t border-border pt-2 text-[11px]">
      {steps.map((s: any) => (
        <li key={s.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
          <span className="grid size-5 place-items-center rounded-full border border-border font-mono text-[10px]">
            {s.step_order + 1}
          </span>
          <span className="truncate">
            <span className="font-mono">{s.type}</span>
            {s.tool && <span className="text-muted-foreground"> · {s.tool}</span>}
          </span>
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
            {s.status}
          </span>
        </li>
      ))}
    </ol>
  );
}
