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
import { QuickTestCard } from "@/components/nexus/QuickTestCard";
// Painéis pesados carregam só quando a aba é aberta (o 3D/three.js não pesa no resto).
const ExecutorPanel = lazy(() =>
  import("@/components/nexus/ExecutorPanel").then((m) => ({ default: m.ExecutorPanel })),
);
const NexusChatPanel = lazy(() =>
  import("@/components/nexus/NexusChatPanel").then((m) => ({ default: m.NexusChatPanel })),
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
const DesignStudioPanel = lazy(() =>
  import("@/components/nexus/DesignStudioPanel").then((m) => ({ default: m.DesignStudioPanel })),
);
const FlowsGuidePanel = lazy(() =>
  import("@/components/nexus/FlowsGuidePanel").then((m) => ({ default: m.FlowsGuidePanel })),
);
const SecurityPanel = lazy(() =>
  import("@/components/nexus/SecurityPanel").then((m) => ({ default: m.SecurityPanel })),
);
const AgentsPanel = lazy(() =>
  import("@/components/nexus/AgentsPanel").then((m) => ({ default: m.AgentsPanel })),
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

type SectionId =
  | "dashboard"
  | "credentials"
  | "providers"
  | "queue"
  | "logs"
  | "monitoring"
  | "n8n"
  | "executor"
  | "missions"
  | "nexus_ia"
  | "nexus_bolt"
  | "smart_routing"
  | "media_queue"
  | "voice_queue"
  | "mesh3d"
  | "design_studio"
  | "flows_guide"
  | "system"
  | "security"
  | "skills"
  | "agents";

type IconCmp = ComponentType<{ className?: string; strokeWidth?: number | string }>;

const NX_ICON = "size-[20px] text-primary opacity-90 shrink-0";
const NX_ICON_SM = "size-[16px] text-primary opacity-90 shrink-0";

function Ico({ as: As, className }: { as: IconCmp; className?: string }) {
  return <As className={className ?? NX_ICON} strokeWidth={1.75} />;
}

const SECTIONS: { id: SectionId; label: string; icon: IconCmp; group: string }[] = [
  { id: "dashboard", label: "Dashboard", icon: BarChart3, group: "Visão geral" },
  { id: "monitoring", label: "Monitoramento", icon: Activity, group: "Visão geral" },
  { id: "logs", label: "Logs", icon: FileText, group: "Visão geral" },
  { id: "nexus_ia", label: "Nexus IA", icon: Sparkles, group: "Nexus" },
  { id: "agents", label: "Agentes", icon: Bot, group: "Nexus" },
  { id: "skills", label: "Skills", icon: BookOpenCheck, group: "Nexus" },
  { id: "credentials", label: "Credenciais", icon: KeyRound, group: "Gateway IA" },
  { id: "providers", label: "Provedores", icon: Bot, group: "Gateway IA" },
  { id: "queue", label: "Fila", icon: RefreshCw, group: "Gateway IA" },
  { id: "smart_routing", label: "Smart Routing", icon: Target, group: "Gateway IA" },
  { id: "n8n", label: "Configuração n8n", icon: PlugZap, group: "Gateway IA" },
  { id: "executor", label: "Executor", icon: MonitorPlay, group: "Automação" },
  { id: "missions", label: "Missões", icon: Rocket, group: "Automação" },
  { id: "nexus_bolt", label: "Nexus Bolt", icon: Zap, group: "Automação" },
  { id: "flows_guide", label: "Fluxos n8n", icon: Workflow, group: "Automação" },
  { id: "design_studio", label: "Design Studio", icon: Palette, group: "Criação" },
  { id: "media_queue", label: "Imagem & Vídeo", icon: ImageIcon, group: "Criação" },
  { id: "voice_queue", label: "Voz & TTS", icon: Mic, group: "Criação" },
  { id: "mesh3d", label: "Gerador 3D", icon: Package, group: "Criação" },
  { id: "security", label: "Segurança", icon: ShieldCheck, group: "Sistema" },
  { id: "system", label: "Sistema", icon: Settings, group: "Sistema" },
];

const SECTION_GROUPS = Array.from(new Set(SECTIONS.map((s) => s.group)));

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
      const { data } = await supabase.from("user_roles").select("role").eq("user_id", u.user.id);
      const ok = !!data?.some((r) => r.role === "admin");
      setAllowed(ok);
      setUserName(u.user.email?.split("@")[0] ?? "Admin");
      if (!ok) navigate({ to: "/" });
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

  const current = SECTIONS.find((s) => s.id === section)!;

  const nav = (
    <nav className="flex flex-col gap-4" aria-label="Seções do painel">
      {SECTION_GROUPS.map((g) => (
        <div key={g}>
          <p className="nx-eyebrow px-3">{g}</p>
          <div className="mt-1.5 flex flex-col gap-0.5">
            {SECTIONS.filter((s) => s.group === g).map((s) => (
              <button
                key={s.id}
                onClick={() => go(s.id)}
                aria-current={section === s.id ? "page" : undefined}
                className={`flex items-center gap-3 rounded-md px-3 py-2 text-left text-sm transition ${
                  section === s.id
                    ? "bg-primary/15 text-primary"
                    : "text-foreground/85 hover:bg-accent/10"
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

  const footerLinks = (
    <div className="flex flex-col gap-2 pt-4 text-xs">
      <Link
        to="/nexus"
        className="inline-flex items-center justify-center gap-2 rounded-md border border-primary/30 px-3 py-2 text-center hover:bg-primary/10"
      >
        <MessageSquare className="size-[14px] text-primary" strokeWidth={1.75} />
        Conversar com a Nexus
      </Link>
      <Link
        to="/"
        className="inline-flex items-center justify-center gap-2 rounded-md border border-border px-3 py-2 text-center"
      >
        <ArrowLeft className="size-[14px] text-primary opacity-90" strokeWidth={1.75} />
        Área operacional
      </Link>
      <button
        onClick={async () => {
          await supabase.auth.signOut();
          navigate({ to: "/auth" });
        }}
        className="inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 text-center text-muted-foreground hover:text-foreground"
      >
        <LogOut className="size-[14px]" strokeWidth={1.75} />
        Sair
      </button>
    </div>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[260px_minmax(0,1fr)]">
      {/* Menu lateral fixo (computador) */}
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r border-border bg-card/60 p-4 backdrop-blur lg:flex">
        <Link to="/" className="mb-5 px-1">
          <Logo />
        </Link>
        {nav}
        <div className="mt-auto">{footerLinks}</div>
      </aside>

      <div className="mx-auto flex w-full max-w-md flex-col px-4 pb-10 pt-4 md:max-w-3xl lg:max-w-none lg:px-8 lg:pt-6 xl:px-10">
        <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
          <button
            onClick={() => setDrawer(true)}
            aria-label="Abrir menu"
            className="grid size-10 shrink-0 place-items-center rounded-md border border-border hover:bg-accent/10 lg:hidden"
          >
            <Menu className="size-[18px] text-primary opacity-90" strokeWidth={1.75} />
          </button>
          <div className="min-w-0">
            <p className="nx-eyebrow hidden lg:block">{current.group}</p>
            <h1 className="flex min-w-0 items-center gap-2 font-display text-lg font-semibold lg:text-2xl">
              <Ico as={current.icon} />
              <span className="truncate">{current.label}</span>
            </h1>
            <p className="truncate text-[11px] text-muted-foreground lg:hidden">olá, {userName}</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-muted-foreground lg:inline">olá, {userName}</span>
            <NexoMascot size={40} compact />
          </div>
        </header>

        <main className="mt-5 min-w-0">
          <Suspense
            fallback={
              <div className="grid place-items-center py-20 text-sm text-muted-foreground">
                <Loader2 className="size-5 animate-spin text-primary" />
              </div>
            }
          >
            {section === "dashboard" && <DashboardSection />}
            {section === "credentials" && <CredentialsSection />}
            {section === "providers" && <ProvidersSection />}
            {section === "queue" && <QueueSection />}
            {section === "logs" && <LogsSection />}
            {section === "monitoring" && <MonitoringSection />}
            {section === "n8n" && <N8nSection />}
            {section === "executor" && <ExecutorPanel />}
            {section === "missions" && <MissionsSection />}
            {section === "nexus_ia" && <NexusChatPanel embedded />}
            {section === "skills" && <SkillsPanel />}
            {section === "agents" && <AgentsPanel />}
            {section === "nexus_bolt" && <NexusBoltPanel />}
            {section === "smart_routing" && <SmartRoutingPanel />}
            {section === "media_queue" && <MediaQueuePanel />}
            {section === "voice_queue" && <VoicePanel />}
            {section === "mesh3d" && <Mesh3DPanel />}
            {section === "design_studio" && <DesignStudioPanel />}
            {section === "flows_guide" && <FlowsGuidePanel />}
            {section === "security" && <SecurityPanel />}
            {section === "system" && <SystemSection />}
          </Suspense>
        </main>
      </div>

      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" onClick={() => setDrawer(false)}>
          <div className="absolute inset-0 bg-black/60" />
          <aside
            className="absolute inset-y-0 left-0 flex w-[80%] max-w-[300px] flex-col overflow-y-auto border-r border-border bg-card p-4"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Menu"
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
            {nav}
            <div className="mt-auto">{footerLinks}</div>
          </aside>
        </div>
      )}
    </div>
  );
}

/* ============================ DASHBOARD ============================ */

function DashboardSection() {
  const clock = useLiveClock();
  const getStats = useServerFn(adminGetStats);
  const { data, refetch } = useQuery({
    queryKey: ["admin-stats"],
    queryFn: () => getStats(),
    refetchInterval: 10_000,
  });
  const testAll = useServerFn(adminTestAllProviders);
  const m = useMutation({
    mutationFn: () => testAll(),
    onSuccess: (r: any) => {
      const ok = r.results.filter((x: any) => x.status === "active").length;
      toast.success(`${ok}/${r.results.length} provedores ativos`);
      refetch();
    },
    onError: (e: any) => toast.error(e.message),
  });

  const providers = data?.providers ?? [];
  const counts = useMemo(() => {
    let active = 0,
      limited = 0,
      errored = 0,
      models = 0;
    for (const p of providers as any[]) {
      if (p.status === "active") active++;
      else if (p.status === "no_credit") limited++;
      else if (p.status === "error") errored++;
      const m = /(\d+)\s*modelos/i.exec(p.notes ?? "");
      if (m) models += parseInt(m[1], 10);
    }
    return { active, limited, errored, models };
  }, [providers]);

  const avg = useMemo(() => {
    const vals = providers.map((p: any) => p.avg_response_ms).filter((v: number) => v > 0);
    if (!vals.length) return 0;
    return Math.round(vals.reduce((a: number, b: number) => a + b, 0) / vals.length);
  }, [providers]);

  return (
    <div className="space-y-3">
      <div className="nx-card p-4">
        <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Agora</p>
        <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{clock.time}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Calendar className={NX_ICON_SM} strokeWidth={1.75} />
            {clock.date}
          </span>
          <span className="opacity-50">·</span>
          <span className="inline-flex items-center gap-1.5">
            <Clock3 className={NX_ICON_SM} strokeWidth={1.75} />
            {clock.time.slice(0, 5)}
          </span>
          <span className="opacity-50">·</span>
          <span className="inline-flex items-center gap-1.5">
            <Globe className={NX_ICON_SM} strokeWidth={1.75} />
            {clock.tz}
          </span>
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card icon={CircleCheck} label="Ativos" value={String(counts.active)} />
        <Card icon={TriangleAlert} label="Limitados" value={String(counts.limited)} />
        <Card icon={CircleX} label="Erro" value={String(counts.errored)} />
        <Card icon={BarChart3} label="Total" value={String(data?.totalProviders ?? 0)} />
        <Card
          icon={Activity}
          label="Requisições"
          value={(data?.totalRequests ?? 0).toLocaleString("pt-BR")}
        />
        <Card icon={Gauge} label="Tempo médio" value={avg ? `${avg}ms` : "—"} />
        <Card icon={Brain} label="Modelos" value={String(counts.models)} />
        <Card icon={Bot} label="Atual" value={data?.currentProvider ?? "—"} />
      </div>

      <button
        disabled={m.isPending}
        onClick={() => m.mutate()}
        className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        <FlaskConical className="size-[16px]" strokeWidth={2} />
        {m.isPending ? "Validando…" : "Validar todos os provedores"}
      </button>
    </div>
  );
}

function Card({ label, value, icon: IconC }: { label: string; value: string; icon?: IconCmp }) {
  return (
    <div className="nx-card p-3">
      <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
        {IconC ? (
          <IconC className="size-[14px] text-primary opacity-90" strokeWidth={1.75} />
        ) : null}
        <span className="truncate">{label}</span>
      </p>
      <p className="mt-1 truncate font-display text-base font-semibold">{value}</p>
    </div>
  );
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

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Edite endpoint, modelo padrão e nome do secret. A chave em si é gerenciada via secrets do
        projeto.
      </p>

      <button
        onClick={() => setShowNew((v) => !v)}
        className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-border py-2 text-sm"
      >
        {showNew ? (
          <X className="size-[14px]" strokeWidth={1.75} />
        ) : (
          <Plus className="size-[14px] text-primary" strokeWidth={1.75} />
        )}
        {showNew ? "Cancelar" : "Adicionar provedor"}
      </button>

      {showNew && <NewProviderForm onSave={(v) => mCreate.mutate(v)} pending={mCreate.isPending} />}

      <ul className="space-y-2">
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
    <li className="nx-card p-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{p.name}</p>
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
      <p className="mt-2 text-[11px] text-muted-foreground">
        Última validação: {p.last_used_at ? new Date(p.last_used_at).toLocaleString("pt-BR") : "—"}
      </p>
      {open && (
        <div className="mt-3 space-y-2">
          <Field label="Nome" value={name} onChange={setName} />
          <Field label="Nome do secret" value={secretName} onChange={setSecretName} mono />
          <Field label="Endpoint" value={baseUrl} onChange={setBaseUrl} mono />
          <Field label="Modelo padrão" value={model} onChange={setModel} mono />
          <div className="flex flex-wrap gap-2 pt-1">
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
        className={`mt-1 w-full rounded-md bg-input/60 px-2.5 py-2 text-sm outline-none focus:bg-input ${mono ? "font-mono text-xs" : ""}`}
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
    <div className="nx-card p-3 space-y-2">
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
        className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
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

  return (
    <ul className="space-y-2">
      {(data ?? []).map((p: any) => (
        <li key={p.id} className="nx-card p-3">
          <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
            <Bot className="size-[18px] text-primary opacity-90" strokeWidth={1.75} />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{p.name}</p>
              <p className="truncate font-mono text-[11px] text-muted-foreground">
                {p.default_model ?? "—"}
              </p>
            </div>
            <StatusBadge status={p.status} />
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center justify-center gap-1">
              <Gauge className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
              {p.avg_response_ms}ms
            </span>
            <span className="inline-flex items-center justify-center gap-1">
              <Activity className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
              {p.request_count}
            </span>
            <span className="inline-flex items-center justify-center gap-1">
              <Tag className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />#
              {p.queue_position}
            </span>
          </div>
          {p.last_error && (
            <p className="mt-2 inline-flex items-center gap-1.5 truncate text-[11px] text-destructive/90">
              <TriangleAlert className="size-[12px]" strokeWidth={1.75} />
              <span className="truncate">{p.last_error}</span>
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              onClick={() => mToggle.mutate({ id: p.id, enabled: !p.enabled })}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs ${p.enabled ? "bg-primary text-primary-foreground" : "border border-border"}`}
            >
              {p.enabled ? (
                <CircleCheck className="size-[12px]" strokeWidth={2} />
              ) : (
                <Circle className="size-[12px]" strokeWidth={1.75} />
              )}
              {p.enabled ? "Ativo" : "Inativo"}
            </button>
            <button
              onClick={() => mTest.mutate(p.id)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs"
            >
              <FlaskConical className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
              Testar
            </button>
            <button
              onClick={() => mMove.mutate({ id: p.id, direction: "up" })}
              aria-label="Subir"
              className="grid size-7 place-items-center rounded-md border border-border"
            >
              <ArrowUp className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
            </button>
            <button
              onClick={() => mMove.mutate({ id: p.id, direction: "down" })}
              aria-label="Descer"
              className="grid size-7 place-items-center rounded-md border border-border"
            >
              <ArrowDown className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
            </button>
          </div>
        </li>
      ))}
    </ul>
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
      <ol className="space-y-2 xl:order-1">
        {active.map((p: any, i: number) => (
          <li
            key={p.id}
            className="nx-card grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 p-3"
          >
            <span className="grid size-7 shrink-0 place-items-center rounded-md bg-primary/15 font-display text-sm font-bold text-primary">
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
          <p className="text-sm text-muted-foreground">Nenhum provedor ativo na fila.</p>
        )}
      </ol>
    </div>
  );
}

/* ============================ LOGS ============================ */

function LogsSection() {
  const list = useServerFn(adminListLogs);
  const clear = useServerFn(adminClearLogs);
  const { data, refetch } = useQuery({
    queryKey: ["admin-logs"],
    queryFn: () => list(),
    refetchInterval: 5000,
  });
  const [fProvider, setFProvider] = useState("");
  const [fStatus, setFStatus] = useState<"all" | "ok" | "err">("all");
  const [fDate, setFDate] = useState("");
  const [fQueue, setFQueue] = useState<"all" | "gateway" | "executor" | "designer" | "midia">(
    "all",
  );

  const mClear = useMutation({
    mutationFn: () => clear(),
    onSuccess: () => {
      toast.success("Logs limpos");
      refetch();
    },
  });

  const filtered = (data ?? []).filter((l: any) => {
    if (fQueue !== "all" && (l.queue ?? "gateway") !== fQueue) return false;
    if (fProvider && !(l.provider_slug ?? "").includes(fProvider.toLowerCase())) return false;
    if (fStatus === "ok" && !l.success) return false;
    if (fStatus === "err" && l.success) return false;
    if (fDate && !new Date(l.ts).toISOString().startsWith(fDate)) return false;
    return true;
  });

  function exportLogs() {
    const blob = new Blob([JSON.stringify(filtered, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nexus-logs-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <input
          placeholder="provedor"
          value={fProvider}
          onChange={(e) => setFProvider(e.target.value)}
          className="rounded-md bg-input/60 px-2.5 py-2 text-xs outline-none focus:bg-input"
        />
        <input
          type="date"
          value={fDate}
          onChange={(e) => setFDate(e.target.value)}
          className="rounded-md bg-input/60 px-2.5 py-2 text-xs outline-none focus:bg-input"
        />
        <select
          value={fStatus}
          onChange={(e) => setFStatus(e.target.value as any)}
          className="col-span-2 rounded-md bg-input/60 px-2.5 py-2 text-xs outline-none focus:bg-input"
        >
          <option value="all">Todos</option>
          <option value="ok">Sucesso</option>
          <option value="err">Erros</option>
        </select>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por fila">
        {(
          [
            ["all", "Todas"],
            ["gateway", "Gateway"],
            ["executor", "Executor"],
            ["designer", "Designer"],
            ["midia", "Mídia"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFQueue(id)}
            className={`rounded-full border px-3 py-1 text-[11px] ${fQueue === id ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <button
          onClick={exportLogs}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-border py-2 text-xs"
        >
          <Download className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
          Exportar
        </button>
        <button
          onClick={() => {
            if (confirm("Apagar todos os logs?")) mClear.mutate();
          }}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-destructive/30 py-2 text-xs text-destructive"
        >
          <Trash2 className="size-[12px]" strokeWidth={1.75} />
          Limpar
        </button>
      </div>
      <ul className="space-y-2">
        {filtered.map((l: any) => (
          <li key={l.id} className="nx-card p-3">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 truncate ${l.success ? "text-[oklch(0.85_0.17_145)]" : "text-destructive"}`}
              >
                {l.success ? (
                  <CircleCheck className="size-[12px]" strokeWidth={2} />
                ) : (
                  <CircleX className="size-[12px]" strokeWidth={2} />
                )}
                <span className="truncate">{l.provider_slug ?? "—"}</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-muted-foreground">
                <Calendar className="size-[11px] text-primary opacity-90" strokeWidth={1.75} />
                {new Date(l.ts).toLocaleString("pt-BR")}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span className="truncate">{l.model ?? "—"}</span>
              <span className="shrink-0">{l.latency_ms}ms</span>
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <span className="rounded-full border border-primary/40 px-2 py-0.5 text-primary">
                fila: {l.queue ?? "gateway"}
              </span>
              {l.caller && <span className="truncate">origem: {l.caller}</span>}
            </div>
            {l.error && (
              <p className="mt-1 inline-flex items-center gap-1.5 truncate text-[11px] text-destructive/80">
                <TriangleAlert className="size-[11px]" strokeWidth={1.75} />
                <span className="truncate">{l.error}</span>
              </p>
            )}
          </li>
        ))}
        {filtered.length === 0 && <p className="text-sm text-muted-foreground">Sem registros.</p>}
      </ul>
    </div>
  );
}

/* ============================ MONITORAMENTO ============================ */

function MonitoringSection() {
  const list = useServerFn(adminListProviders);
  const logs = useServerFn(adminListLogs);
  const { data: providers } = useQuery({
    queryKey: ["mon-prov"],
    queryFn: () => list(),
    refetchInterval: 10_000,
  });
  const { data: logsData } = useQuery({
    queryKey: ["mon-logs"],
    queryFn: () => logs(),
    refetchInterval: 10_000,
  });

  const now = Date.now();
  const last1h = (logsData ?? []).filter((l: any) => now - new Date(l.ts).getTime() < 3600_000);
  const last24h = (logsData ?? []).filter((l: any) => now - new Date(l.ts).getTime() < 86400_000);
  const failures = (logsData ?? []).filter((l: any) => !l.success).length;
  const total = (logsData ?? []).length;
  const successRate = total ? Math.round(((total - failures) / total) * 100) : 100;
  const avg = (() => {
    const v = (logsData ?? []).map((l: any) => l.latency_ms).filter(Boolean);
    if (!v.length) return 0;
    return Math.round(v.reduce((a: number, b: number) => a + b, 0) / v.length);
  })();

  const perProvider: Record<string, number> = {};
  for (const l of (logsData ?? []) as any[]) {
    perProvider[l.provider_slug ?? "—"] = (perProvider[l.provider_slug ?? "—"] ?? 0) + 1;
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Card icon={Activity} label="1h" value={String(last1h.length)} />
        <Card icon={BarChart3} label="24h" value={String(last24h.length)} />
        <Card icon={CircleX} label="Falhas" value={String(failures)} />
        <Card icon={Gauge} label="Médio" value={avg ? `${avg}ms` : "—"} />
        <Card icon={CircleCheck} label="Disponibilidade" value={`${successRate}%`} />
        <Card icon={Settings} label="Provedores" value={String(providers?.length ?? 0)} />
      </div>

      <div className="nx-card p-3">
        <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
          <Brain className="size-[12px] text-primary opacity-90" strokeWidth={1.75} />
          Consumo por provedor
        </p>
        <ul className="mt-2 space-y-1.5">
          {Object.entries(perProvider)
            .sort((a, b) => b[1] - a[1])
            .map(([slug, count]) => {
              const max = Math.max(...Object.values(perProvider));
              const pct = Math.round((count / max) * 100);
              return (
                <li key={slug}>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="truncate">{slug}</span>
                    <span className="text-muted-foreground">{count}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          {!Object.keys(perProvider).length && (
            <p className="text-xs text-muted-foreground">Sem dados.</p>
          )}
        </ul>
      </div>
    </div>
  );
}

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
    <div className="space-y-3">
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

const NEXUS_VERSION = "1.4.0";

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
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Card icon={Tag} label="Versão" value={NEXUS_VERSION} />
        <Card
          icon={Calendar}
          label="Atualizado"
          value={lastUpdate ? new Date(lastUpdate).toLocaleString("pt-BR") : "—"}
        />
        <Card icon={Bot} label="Provedores" value={String(providers.length)} />
        <Card icon={Brain} label="Modelos" value={String(totalModels)} />
        <Card icon={Package} label="Gratuitos" value={String(freeModels)} />
        <Card icon={Package} label="Pagos" value={String(paidModels)} />
      </div>
      <div className="nx-card p-4 text-center">
        <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
          Status geral
        </p>
        <p
          className={`mt-2 inline-flex items-center justify-center gap-2 font-display text-xl font-semibold ${statusColor}`}
        >
          <StatusIcon className="size-[20px]" strokeWidth={2} />
          {statusLabel}
        </p>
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
    <div className="space-y-3">
      <div className="nx-card p-4">
        <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
          <Target className={NX_ICON_SM} strokeWidth={1.75} />
          Nova missão
        </p>
        <textarea
          value={objective}
          onChange={(e) => setObjective(e.target.value)}
          placeholder="Descreva o objetivo. Ex: criar um logo minimalista em amarelo para a Nexus."
          className="mt-2 h-24 w-full resize-none rounded-md border border-border bg-background/50 p-2 text-sm outline-none focus:border-primary"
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

      <div className="grid grid-cols-2 gap-3">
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
              <li key={m.id} className="rounded-md border border-border p-2">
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
