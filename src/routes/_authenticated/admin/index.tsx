import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Logo } from "@/components/nexus/Logo";
import { StatusBadge } from "@/components/nexus/StatusBadge";
import { toast } from "sonner";
import {
  adminGetStats, adminListProviders, adminListLogs,
  adminToggleProvider, adminTestProvider, adminTestAllProviders,
  adminReorderProvider, adminDeleteProvider, adminCreateProvider,
  adminUpdateProvider, adminGetGatewayConfig, adminGetSecretsStatus,
  adminClearLogs,
} from "@/lib/nexus/admin.functions";

export const Route = createFileRoute("/_authenticated/admin/")({
  component: AdminApp,
});

type SectionId =
  | "dashboard" | "credentials" | "providers" | "queue"
  | "logs" | "monitoring" | "n8n" | "system";

const SECTIONS: { id: SectionId; label: string; icon: string }[] = [
  { id: "dashboard",   label: "Dashboard",        icon: "📊" },
  { id: "credentials", label: "Credenciais",      icon: "🔑" },
  { id: "providers",   label: "Provedores",       icon: "🤖" },
  { id: "queue",       label: "Fila",             icon: "🔄" },
  { id: "logs",        label: "Logs",             icon: "📜" },
  { id: "monitoring",  label: "Monitoramento",    icon: "📈" },
  { id: "n8n",         label: "Configuração n8n", icon: "🔌" },
  { id: "system",      label: "Sistema",          icon: "⚙️" },
];

function useLiveClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return { now, tz, date: now.toLocaleDateString("pt-BR"), time: now.toLocaleTimeString("pt-BR", { hour12: false }) };
}

function AdminApp() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [userName, setUserName] = useState<string>("Admin");
  const [section, setSection] = useState<SectionId>("dashboard");
  const [drawer, setDrawer] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) { navigate({ to: "/auth" }); return; }
      const { data } = await supabase.from("user_roles").select("role").eq("user_id", u.user.id);
      const ok = !!data?.some((r) => r.role === "admin");
      setAllowed(ok);
      setUserName(u.user.email?.split("@")[0] ?? "Admin");
      if (!ok) navigate({ to: "/" });
    })();
  }, [navigate]);

  if (allowed === null) {
    return <div className="grid min-h-dvh place-items-center text-sm text-muted-foreground">Carregando…</div>;
  }
  if (!allowed) return null;

  const current = SECTIONS.find((s) => s.id === section)!;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pb-8 pt-4">
      <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
        <button
          onClick={() => setDrawer(true)}
          aria-label="Abrir menu"
          className="grid size-10 shrink-0 place-items-center rounded-md border border-border hover:bg-accent/10"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-semibold">{current.icon} {current.label}</p>
          <p className="truncate text-[11px] text-muted-foreground">olá, {userName}</p>
        </div>
        <Link to="/" className="shrink-0 rounded-md border border-border px-2.5 py-1.5 text-xs">↩</Link>
      </header>

      <main className="mt-5 min-w-0">
        {section === "dashboard"   && <DashboardSection />}
        {section === "credentials" && <CredentialsSection />}
        {section === "providers"   && <ProvidersSection />}
        {section === "queue"       && <QueueSection />}
        {section === "logs"        && <LogsSection />}
        {section === "monitoring"  && <MonitoringSection />}
        {section === "n8n"         && <N8nSection />}
        {section === "system"      && <SystemSection />}
      </main>

      {drawer && (
        <div className="fixed inset-0 z-50" onClick={() => setDrawer(false)}>
          <div className="absolute inset-0 bg-black/60" />
          <aside
            className="absolute inset-y-0 left-0 flex w-[78%] max-w-[300px] flex-col bg-card border-r border-border p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <Logo />
              <button onClick={() => setDrawer(false)} className="text-muted-foreground" aria-label="Fechar">✕</button>
            </div>
            <p className="mt-4 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Administração</p>
            <nav className="mt-2 flex flex-col gap-1">
              {SECTIONS.map((s) => (
                <button
                  key={s.id}
                  onClick={() => { setSection(s.id); setDrawer(false); }}
                  className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm ${
                    section === s.id ? "bg-primary/15 text-primary" : "hover:bg-accent/10"
                  }`}
                >
                  <span>{s.icon}</span>
                  <span>{s.label}</span>
                </button>
              ))}
            </nav>
            <div className="mt-auto flex flex-col gap-2 pt-4 text-xs">
              <Link to="/" className="rounded-md border border-border px-3 py-2 text-center">Área operacional</Link>
              <button
                onClick={async () => { await supabase.auth.signOut(); navigate({ to: "/auth" }); }}
                className="rounded-md px-3 py-2 text-center text-muted-foreground hover:text-foreground"
              >
                Sair
              </button>
            </div>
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
  const { data, refetch } = useQuery({ queryKey: ["admin-stats"], queryFn: () => getStats(), refetchInterval: 10_000 });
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
    let active = 0, limited = 0, errored = 0, models = 0;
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
        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">📅 {clock.date} · 🌎 {clock.tz}</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Card label="🟢 Ativos" value={String(counts.active)} />
        <Card label="🟡 Limitados" value={String(counts.limited)} />
        <Card label="🔴 Erro" value={String(counts.errored)} />
        <Card label="📊 Total" value={String(data?.totalProviders ?? 0)} />
        <Card label="📈 Requisições" value={(data?.totalRequests ?? 0).toLocaleString("pt-BR")} />
        <Card label="⚡ Tempo médio" value={avg ? `${avg}ms` : "—"} />
        <Card label="🧠 Modelos" value={String(counts.models)} />
        <Card label="🤖 Atual" value={data?.currentProvider ?? "—"} />
      </div>

      <button
        disabled={m.isPending}
        onClick={() => m.mutate()}
        className="w-full rounded-md bg-primary py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {m.isPending ? "Validando…" : "🧪 Validar todos os provedores"}
      </button>
    </div>
  );
}

function Card({ label, value }: { label: string; value: string }) {
  return (
    <div className="nx-card p-3">
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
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
    onSuccess: () => { toast.success("Salvo"); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });
  const mDel = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => { toast.success("Removido"); refresh(); },
  });
  const mTest = useMutation({
    mutationFn: (id: string) => test({ data: { id } }),
    onSuccess: (r: any) => { r.ok ? toast.success("Conexão OK") : toast.error(r.message); refresh(); },
  });
  const mCreate = useMutation({
    mutationFn: (v: any) => create({ data: v }),
    onSuccess: () => { toast.success("Provedor criado"); refresh(); setShowNew(false); },
    onError: (e: any) => toast.error(e.message),
  });

  const [showNew, setShowNew] = useState(false);

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Edite endpoint, modelo padrão e nome do secret. A chave em si é gerenciada via secrets do projeto.
      </p>

      <button
        onClick={() => setShowNew((v) => !v)}
        className="w-full rounded-md border border-border py-2 text-sm"
      >
        {showNew ? "Cancelar" : "➕ Adicionar provedor"}
      </button>

      {showNew && <NewProviderForm onSave={(v) => mCreate.mutate(v)} pending={mCreate.isPending} />}

      <ul className="space-y-2">
        {(providers ?? []).map((p: any) => (
          <CredentialCard
            key={p.id}
            p={p}
            hasKey={!!keyStatus?.[p.id]}
            onSave={(patch) => mUpdate.mutate({ id: p.id, ...patch })}
            onDelete={() => { if (confirm(`Remover ${p.name}?`)) mDel.mutate(p.id); }}
            onTest={() => mTest.mutate(p.id)}
            testing={mTest.isPending}
          />
        ))}
      </ul>
    </div>
  );
}

function CredentialCard({ p, hasKey, onSave, onDelete, onTest, testing }: { p: any; hasKey: boolean; onSave: (patch: any) => void; onDelete: () => void; onTest: () => void; testing: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(p.name);
  const [secretName, setSecretName] = useState(p.secret_name);
  const [baseUrl, setBaseUrl] = useState(p.base_url);
  const [model, setModel] = useState(p.default_model ?? "");

  useEffect(() => { setName(p.name); setSecretName(p.secret_name); setBaseUrl(p.base_url); setModel(p.default_model ?? ""); }, [p.id]);

  return (
    <li className="nx-card p-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{p.name}</p>
          <p className="truncate font-mono text-[11px] text-muted-foreground">
            {hasKey ? "🔓" : "🔒"} {p.secret_name}
          </p>
        </div>
        <button onClick={() => setOpen((v) => !v)} className="shrink-0 rounded-md border border-border px-2 py-1 text-xs">
          {open ? "Fechar" : "✏️"}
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
              onClick={() => onSave({ name, secret_name: secretName, base_url: baseUrl, default_model: model || null })}
              className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
            >💾 Salvar</button>
            <button onClick={onTest} disabled={testing} className="rounded-md border border-border px-3 py-1.5 text-xs disabled:opacity-50">
              {testing ? "…" : "✅ Validar"}
            </button>
            <button onClick={onDelete} className="ml-auto rounded-md px-3 py-1.5 text-xs text-destructive">🗑️ Remover</button>
          </div>
        </div>
      )}
    </li>
  );
}

function Field({ label, value, onChange, mono = false }: { label: string; value: string; onChange: (v: string) => void; mono?: boolean }) {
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
        onClick={() => onSave({ slug, name, secret_name: secretName, base_url: baseUrl, default_model: model || undefined })}
        className="w-full rounded-md bg-primary py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >Criar</button>
    </div>
  );
}

/* ============================ PROVEDORES ============================ */

function ProvidersSection() {
  const list = useServerFn(adminListProviders);
  const toggle = useServerFn(adminToggleProvider);
  const test = useServerFn(adminTestProvider);
  const reorder = useServerFn(adminReorderProvider);
  const { data, refetch } = useQuery({ queryKey: ["prov-list"], queryFn: () => list(), refetchInterval: 10_000 });

  const mToggle = useMutation({ mutationFn: (v: any) => toggle({ data: v }), onSuccess: () => refetch() });
  const mTest = useMutation({
    mutationFn: (id: string) => test({ data: { id } }),
    onSuccess: (r: any) => { r.ok ? toast.success(`OK · ${r.picked_model ?? ""}`) : toast.error(r.message); refetch(); },
  });
  const mMove = useMutation({ mutationFn: (v: any) => reorder({ data: v }), onSuccess: () => refetch() });

  return (
    <ul className="space-y-2">
      {(data ?? []).map((p: any) => (
        <li key={p.id} className="nx-card p-3">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{p.name}</p>
              <p className="truncate font-mono text-[11px] text-muted-foreground">
                {p.default_model ?? "—"}
              </p>
            </div>
            <StatusBadge status={p.status} />
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[11px] text-muted-foreground">
            <span>⚡ {p.avg_response_ms}ms</span>
            <span>📈 {p.request_count}</span>
            <span>#{p.queue_position}</span>
          </div>
          {p.last_error && <p className="mt-2 truncate text-[11px] text-destructive/90">⚠ {p.last_error}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={() => mToggle.mutate({ id: p.id, enabled: !p.enabled })}
              className={`rounded-md px-2.5 py-1 text-xs ${p.enabled ? "bg-primary text-primary-foreground" : "border border-border"}`}>
              {p.enabled ? "Ativo" : "Inativo"}
            </button>
            <button onClick={() => mTest.mutate(p.id)} className="rounded-md border border-border px-2.5 py-1 text-xs">🧪 Testar</button>
            <button onClick={() => mMove.mutate({ id: p.id, direction: "up" })} className="rounded-md border border-border px-2 py-1 text-xs">↑</button>
            <button onClick={() => mMove.mutate({ id: p.id, direction: "down" })} className="rounded-md border border-border px-2 py-1 text-xs">↓</button>
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ============================ FILA ============================ */

function QueueSection() {
  const list = useServerFn(adminListProviders);
  const { data } = useQuery({ queryKey: ["queue-list"], queryFn: () => list(), refetchInterval: 5000 });
  const active = (data ?? []).filter((p: any) => p.enabled);
  return (
    <ol className="space-y-2">
      {active.map((p: any, i: number) => (
        <li key={p.id} className="nx-card grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 p-3">
          <span className="grid size-7 shrink-0 place-items-center rounded-md bg-primary/15 font-display text-sm font-bold text-primary">{i + 1}</span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{p.name}</p>
            <p className="truncate font-mono text-[11px] text-muted-foreground">{p.default_model ?? "—"}</p>
            <p className="truncate text-[11px] text-muted-foreground">
              ⚡ {p.avg_response_ms}ms · 🕒 {p.last_used_at ? new Date(p.last_used_at).toLocaleString("pt-BR") : "—"}
            </p>
          </div>
          <StatusBadge status={p.status} />
        </li>
      ))}
      {active.length === 0 && <p className="text-sm text-muted-foreground">Nenhum provedor ativo na fila.</p>}
    </ol>
  );
}

/* ============================ LOGS ============================ */

function LogsSection() {
  const list = useServerFn(adminListLogs);
  const clear = useServerFn(adminClearLogs);
  const { data, refetch } = useQuery({ queryKey: ["admin-logs"], queryFn: () => list(), refetchInterval: 5000 });
  const [fProvider, setFProvider] = useState("");
  const [fStatus, setFStatus] = useState<"all" | "ok" | "err">("all");
  const [fDate, setFDate] = useState("");

  const mClear = useMutation({
    mutationFn: () => clear(),
    onSuccess: () => { toast.success("Logs limpos"); refetch(); },
  });

  const filtered = (data ?? []).filter((l: any) => {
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
    a.href = url; a.download = `nexus-logs-${Date.now()}.json`; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <input
          placeholder="🤖 provedor"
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
      <div className="flex gap-2">
        <button onClick={exportLogs} className="flex-1 rounded-md border border-border py-2 text-xs">📤 Exportar</button>
        <button onClick={() => { if (confirm("Apagar todos os logs?")) mClear.mutate(); }}
          className="flex-1 rounded-md border border-destructive/30 py-2 text-xs text-destructive">🗑️ Limpar</button>
      </div>
      <ul className="space-y-2">
        {filtered.map((l: any) => (
          <li key={l.id} className="nx-card p-3">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-xs">
              <span className={`truncate ${l.success ? "text-[oklch(0.85_0.17_145)]" : "text-destructive"}`}>
                {l.success ? "OK" : "ERR"} · {l.provider_slug ?? "—"}
              </span>
              <span className="shrink-0 text-muted-foreground">{new Date(l.ts).toLocaleString("pt-BR")}</span>
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
              <span className="truncate">{l.model ?? "—"}</span>
              <span className="shrink-0">{l.latency_ms}ms</span>
            </div>
            {l.error && <p className="mt-1 truncate text-[11px] text-destructive/80">{l.error}</p>}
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
  const { data: providers } = useQuery({ queryKey: ["mon-prov"], queryFn: () => list(), refetchInterval: 10_000 });
  const { data: logsData } = useQuery({ queryKey: ["mon-logs"], queryFn: () => logs(), refetchInterval: 10_000 });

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
        <Card label="📈 1h" value={String(last1h.length)} />
        <Card label="📊 24h" value={String(last24h.length)} />
        <Card label="❌ Falhas" value={String(failures)} />
        <Card label="⚡ Médio" value={avg ? `${avg}ms` : "—"} />
        <Card label="🟢 Disponibilidade" value={`${successRate}%`} />
        <Card label="⚙️ Provedores" value={String(providers?.length ?? 0)} />
      </div>

      <div className="nx-card p-3">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Consumo por provedor</p>
        <ul className="mt-2 space-y-1.5">
          {Object.entries(perProvider).sort((a, b) => b[1] - a[1]).map(([slug, count]) => {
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
          {!Object.keys(perProvider).length && <p className="text-xs text-muted-foreground">Sem dados.</p>}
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
  const token = data?.token ?? "";
  const auth = token ? `Authorization: Bearer ${token}` : "Authorization: Bearer <NEXUS_GATEWAY_TOKEN>";

  const example = `POST ${endpoint}
${auth}
Content-Type: application/json

{
  "model": "auto",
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
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">🌐 Endpoint OpenAI-Compatible</p>
        <p className="mt-2 break-all font-mono text-xs">{endpoint}</p>
        <button onClick={() => copy(endpoint, "Endpoint copiado")} className="mt-2 w-full rounded-md border border-border py-2 text-xs">📋 Copiar endpoint</button>
      </div>

      <div className="nx-card p-3">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">🔐 Gateway Token</p>
        {data?.hasToken ? (
          <>
            <p className="mt-2 break-all font-mono text-xs">{auth}</p>
            <button onClick={() => copy(auth, "Header copiado")} className="mt-2 w-full rounded-md border border-border py-2 text-xs">📋 Copiar Authorization</button>
          </>
        ) : (
          <p className="mt-2 text-[11px] text-muted-foreground">
            Nenhum token configurado. O endpoint aceita qualquer requisição. Configure <span className="font-mono">NEXUS_GATEWAY_TOKEN</span> nos secrets para proteger.
          </p>
        )}
      </div>

      <div className="nx-card p-3">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">📄 Exemplo n8n completo</p>
        <pre className="mt-2 max-h-64 overflow-auto rounded-md bg-background/50 p-2 font-mono text-[10.5px] leading-relaxed">
{example}
        </pre>
        <button onClick={() => copy(example, "Exemplo copiado")} className="mt-2 w-full rounded-md bg-primary py-2 text-xs font-semibold text-primary-foreground">📋 Copiar configuração completa</button>
      </div>

      <div className="nx-card p-3 text-xs leading-relaxed text-muted-foreground">
        <p className="text-foreground">Como usar no n8n</p>
        <ol className="mt-2 list-inside list-decimal space-y-1">
          <li>HTTP Request node, método <span className="font-mono">POST</span>.</li>
          <li>Cole o endpoint acima.</li>
          <li>Adicione o header <span className="font-mono">Authorization</span>.</li>
          <li>Body JSON no formato OpenAI Chat Completions.</li>
        </ol>
      </div>
    </div>
  );
}

/* ============================ SISTEMA ============================ */

const NEXUS_VERSION = "1.4.0";

function SystemSection() {
  const getStats = useServerFn(adminGetStats);
  const { data } = useQuery({ queryKey: ["sys-stats"], queryFn: () => getStats(), refetchInterval: 30_000 });

  const providers = data?.providers ?? [];
  let totalModels = 0, freeModels = 0, paidModels = 0;
  for (const p of providers as any[]) {
    const t = /(\d+)\s*modelos/i.exec(p.notes ?? "");
    const f = /(\d+)\s*gratuitos/i.exec(p.notes ?? "");
    if (t) totalModels += parseInt(t[1], 10);
    if (f) freeModels += parseInt(f[1], 10);
  }
  paidModels = Math.max(0, totalModels - freeModels);

  const lastUpdate = providers.reduce((acc: string | null, p: any) => {
    if (!p.updated_at) return acc;
    if (!acc || new Date(p.updated_at) > new Date(acc)) return p.updated_at;
    return acc;
  }, null as string | null);

  const overall =
    data?.activeCount && data.activeCount > 0 ? "🟢 Operacional" :
    providers.length === 0 ? "⚪ Não configurado" : "🔴 Indisponível";

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Card label="🏷️ Versão" value={NEXUS_VERSION} />
        <Card label="📅 Atualizado" value={lastUpdate ? new Date(lastUpdate).toLocaleString("pt-BR") : "—"} />
        <Card label="🤖 Provedores" value={String(providers.length)} />
        <Card label="🧠 Modelos" value={String(totalModels)} />
        <Card label="🆓 Gratuitos" value={String(freeModels)} />
        <Card label="💰 Pagos" value={String(paidModels)} />
      </div>
      <div className="nx-card p-4 text-center">
        <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Status geral</p>
        <p className="mt-2 font-display text-xl font-semibold">{overall}</p>
      </div>
    </div>
  );
}
