// Nexus Bolt — painel principal.
// Sub-abas totalmente funcionais contra Supabase (Projetos, Arquivos, Memória,
// Ações, Logs, Runners). Terminal/Preview/Build/Deploy/Git exigem runner
// cadastrado e ativo — estado exibido honestamente quando não configurado.
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Zap, FolderKanban, FileCode2, Brain, ListChecks, ScrollText, ServerCog,
  Plus, Save, Trash2, RefreshCw, Play, Terminal as TermIcon, Rocket, GitBranch,
  Hammer, MonitorPlay, ChevronRight, Check, X, AlertTriangle, Loader2,
} from "lucide-react";
import {
  boltListRunners, boltUpsertRunner, boltDeleteRunner, boltPingRunner,
  boltListProjects, boltCreateProject, boltDeleteProject,
  boltListFiles, boltReadFile, boltWriteFile, boltDeleteFile,
  boltListMemory, boltWriteMemory,
  boltListActions, boltGetActionLogs, boltDispatchAction,
} from "@/lib/bolt/bolt.functions";
import { ACTION_KINDS, type BoltActionKind } from "@/lib/bolt/actions";

type Tab =
  | "dashboard" | "projects" | "files" | "memory" | "actions" | "logs"
  | "runners" | "terminal" | "build" | "preview" | "deploy" | "git";

const TABS: { id: Tab; label: string; icon: any }[] = [
  { id: "dashboard", label: "Dashboard",   icon: Zap },
  { id: "projects",  label: "Projetos",    icon: FolderKanban },
  { id: "files",     label: "Arquivos",    icon: FileCode2 },
  { id: "memory",    label: "Memória",     icon: Brain },
  { id: "actions",   label: "Ações",       icon: ListChecks },
  { id: "logs",      label: "Logs",        icon: ScrollText },
  { id: "runners",   label: "Runners",     icon: ServerCog },
  { id: "terminal",  label: "Terminal",    icon: TermIcon },
  { id: "build",     label: "Build",       icon: Hammer },
  { id: "preview",   label: "Preview",     icon: MonitorPlay },
  { id: "deploy",    label: "Deploy",      icon: Rocket },
  { id: "git",       label: "Git",         icon: GitBranch },
];

export function NexusBoltPanel() {
  const [tab, setTab] = useState<Tab>("dashboard");
  const [projectId, setProjectId] = useState<string | null>(null);

  const listProjects = useServerFn(boltListProjects);
  const { data: projects = [] } = useQuery({ queryKey: ["bolt.projects"], queryFn: () => listProjects() });

  useEffect(() => {
    if (!projectId && projects.length > 0) setProjectId(projects[0].id);
  }, [projects, projectId]);

  const current = projects.find((p: any) => p.id === projectId) ?? null;

  return (
    <section className="flex flex-col gap-4">
      {/* Sub-nav horizontal */}
      <div className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 scrollbar-none">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = t.id === tab;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] transition ${
                active ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-accent/10"
              }`}
            >
              <Icon className="size-3.5" strokeWidth={1.75} />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Seletor de projeto (compartilhado por várias abas) */}
      {["files","memory","actions","logs","terminal","build","preview","deploy","git"].includes(tab) && (
        <ProjectSelector projects={projects} value={projectId} onChange={setProjectId} />
      )}

      {tab === "dashboard" && <DashboardTab projects={projects} onOpen={(id) => { setProjectId(id); setTab("files"); }} />}
      {tab === "projects" && <ProjectsTab />}
      {tab === "files"    && current && <FilesTab project={current} />}
      {tab === "memory"   && current && <MemoryTab project={current} />}
      {tab === "actions"  && current && <ActionsTab project={current} />}
      {tab === "logs"     && current && <LogsTab project={current} />}
      {tab === "runners"  && <RunnersTab />}
      {tab === "terminal" && current && <TerminalTab project={current} />}
      {tab === "build"    && current && <RunActionCard project={current} kind="run_build"    title="Build"   help="Executa o script de build via runner." />}
      {tab === "preview"  && current && <RunActionCard project={current} kind="run_preview"  title="Preview" help="Sobe o preview em background no runner." />}
      {tab === "deploy"   && current && <DeployTab project={current} />}
      {tab === "git"      && current && <GitTab project={current} />}

      {["files","memory","actions","logs","terminal","build","preview","deploy","git"].includes(tab) && !current && (
        <EmptyHint>Crie ou selecione um projeto na aba <b>Projetos</b>.</EmptyHint>
      )}
    </section>
  );
}

// ==================== Helpers UI ====================

function Card({ children, className = "" }: any) {
  return <div className={`rounded-lg border border-border bg-card p-4 ${className}`}>{children}</div>;
}
function EmptyHint({ children }: any) {
  return <Card className="text-center text-sm text-muted-foreground">{children}</Card>;
}
function StatusPill({ status }: { status: string }) {
  const map: Record<string, string> = {
    succeeded: "bg-green-500/15 text-green-400 border-green-500/30",
    running: "bg-blue-500/15 text-blue-400 border-blue-500/30",
    failed: "bg-red-500/15 text-red-400 border-red-500/30",
    queued: "bg-muted text-muted-foreground border-border",
    dispatching: "bg-yellow-500/15 text-yellow-400 border-yellow-500/30",
    awaiting_runner: "bg-orange-500/15 text-orange-400 border-orange-500/30",
    cancelled: "bg-muted text-muted-foreground border-border",
    online: "bg-green-500/15 text-green-400 border-green-500/30",
    offline: "bg-red-500/15 text-red-400 border-red-500/30",
  };
  return <span className={`rounded-full border px-2 py-0.5 text-[10px] ${map[status] ?? "border-border text-muted-foreground"}`}>{status}</span>;
}

function ProjectSelector({ projects, value, onChange }: any) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="text-muted-foreground">Projeto:</span>
      <select
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value || null)}
        className="flex-1 rounded-md border border-border bg-background px-2 py-1.5 text-xs"
      >
        {projects.length === 0 && <option value="">— nenhum —</option>}
        {projects.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </div>
  );
}

// ==================== Dashboard ====================

function DashboardTab({ projects, onOpen }: { projects: any[]; onOpen: (id: string) => void }) {
  const listRunners = useServerFn(boltListRunners);
  const listActions = useServerFn(boltListActions);
  const { data: runners = [] } = useQuery({ queryKey: ["bolt.runners"], queryFn: () => listRunners() });
  const { data: actions = [] } = useQuery({ queryKey: ["bolt.actions.all"], queryFn: () => listActions({ data: { limit: 20 } }) });

  const online = runners.filter((r: any) => r.status === "online").length;
  const running = actions.filter((a: any) => a.status === "running" || a.status === "dispatching").length;
  const failed = actions.filter((a: any) => a.status === "failed").length;

  return (
    <div className="grid grid-cols-2 gap-2">
      <Card><p className="text-[10px] uppercase text-muted-foreground">Projetos</p><p className="mt-1 text-2xl font-semibold">{projects.length}</p></Card>
      <Card><p className="text-[10px] uppercase text-muted-foreground">Runners online</p><p className="mt-1 text-2xl font-semibold">{online}/{runners.length}</p></Card>
      <Card><p className="text-[10px] uppercase text-muted-foreground">Ações rodando</p><p className="mt-1 text-2xl font-semibold">{running}</p></Card>
      <Card><p className="text-[10px] uppercase text-muted-foreground">Ações falhas</p><p className="mt-1 text-2xl font-semibold text-red-400">{failed}</p></Card>
      <Card className="col-span-2">
        <p className="mb-2 text-xs font-semibold">Projetos recentes</p>
        {projects.length === 0
          ? <p className="text-xs text-muted-foreground">Nenhum projeto ainda.</p>
          : (
            <ul className="flex flex-col gap-1">
              {projects.slice(0, 5).map((p: any) => (
                <li key={p.id}>
                  <button onClick={() => onOpen(p.id)}
                    className="flex w-full items-center justify-between rounded-md border border-border px-3 py-2 text-left text-xs hover:bg-accent/10">
                    <span className="truncate">{p.name}</span>
                    <ChevronRight className="size-3.5 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          )}
      </Card>
    </div>
  );
}

// ==================== Projects ====================

function ProjectsTab() {
  const qc = useQueryClient();
  const list = useServerFn(boltListProjects);
  const create = useServerFn(boltCreateProject);
  const del = useServerFn(boltDeleteProject);
  const { data: projects = [], isLoading } = useQuery({ queryKey: ["bolt.projects"], queryFn: () => list() });

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [framework, setFramework] = useState("");
  const [language, setLanguage] = useState("");

  const m = useMutation({
    mutationFn: () => create({ data: { name, description, framework, language } }),
    onSuccess: () => { toast.success("Projeto criado"); setName(""); setDescription(""); setFramework(""); setLanguage(""); qc.invalidateQueries({ queryKey: ["bolt.projects"] }); },
    onError: (e: any) => toast.error(e.message),
  });
  const rm = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => { toast.success("Excluído"); qc.invalidateQueries({ queryKey: ["bolt.projects"] }); },
  });

  return (
    <div className="flex flex-col gap-3">
      <Card>
        <p className="mb-2 text-xs font-semibold">Novo projeto</p>
        <div className="grid gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome" className="rounded-md border border-border bg-background px-3 py-2 text-xs" />
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Descrição" className="rounded-md border border-border bg-background px-3 py-2 text-xs" />
          <div className="grid grid-cols-2 gap-2">
            <input value={framework} onChange={(e) => setFramework(e.target.value)} placeholder="Framework" className="rounded-md border border-border bg-background px-3 py-2 text-xs" />
            <input value={language} onChange={(e) => setLanguage(e.target.value)} placeholder="Linguagem" className="rounded-md border border-border bg-background px-3 py-2 text-xs" />
          </div>
          <button onClick={() => name && m.mutate()} disabled={!name || m.isPending}
            className="flex items-center justify-center gap-2 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50">
            {m.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />} Criar
          </button>
        </div>
      </Card>

      {isLoading && <EmptyHint>Carregando…</EmptyHint>}
      {projects.map((p: any) => (
        <Card key={p.id}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-semibold text-sm">{p.name}</p>
              <p className="text-[11px] text-muted-foreground">{p.framework ?? "—"} · {p.language ?? "—"}</p>
              {p.description && <p className="mt-1 text-xs text-muted-foreground">{p.description}</p>}
            </div>
            <button onClick={() => confirm("Excluir projeto?") && rm.mutate(p.id)}
              className="shrink-0 rounded-md border border-border p-1.5 text-red-400 hover:bg-accent/10">
              <Trash2 className="size-3.5" />
            </button>
          </div>
        </Card>
      ))}
    </div>
  );
}

// ==================== Files ====================

function FilesTab({ project }: { project: any }) {
  const qc = useQueryClient();
  const list = useServerFn(boltListFiles);
  const read = useServerFn(boltReadFile);
  const write = useServerFn(boltWriteFile);
  const del = useServerFn(boltDeleteFile);
  const { data: files = [] } = useQuery({
    queryKey: ["bolt.files", project.id],
    queryFn: () => list({ data: { project_id: project.id } }),
  });
  const [selected, setSelected] = useState<string | null>(null);
  const [pathInput, setPathInput] = useState("");
  const [content, setContent] = useState("");

  useEffect(() => {
    if (!selected) { setPathInput(""); setContent(""); return; }
    read({ data: { id: selected } }).then((r: any) => { setPathInput(r.path); setContent(r.content ?? ""); });
  }, [selected, read]);

  const save = useMutation({
    mutationFn: () => write({ data: { project_id: project.id, path: pathInput, content } }),
    onSuccess: () => { toast.success("Salvo"); qc.invalidateQueries({ queryKey: ["bolt.files", project.id] }); },
    onError: (e: any) => toast.error(e.message),
  });
  const rm = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => { toast.success("Excluído"); setSelected(null); qc.invalidateQueries({ queryKey: ["bolt.files", project.id] }); },
  });

  return (
    <div className="grid grid-cols-1 gap-3">
      <Card>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs font-semibold">Arquivos ({files.length})</p>
          <button onClick={() => { setSelected(null); setPathInput("src/novo.txt"); setContent(""); }}
            className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] hover:bg-accent/10">
            <Plus className="size-3" /> Novo
          </button>
        </div>
        {files.length === 0 && <p className="text-xs text-muted-foreground">Nenhum arquivo.</p>}
        <ul className="max-h-48 overflow-auto">
          {files.map((f: any) => (
            <li key={f.id}>
              <button onClick={() => setSelected(f.id)}
                className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs ${selected === f.id ? "bg-primary/10 text-primary" : "hover:bg-accent/10"}`}>
                <span className="truncate">{f.path}</span>
                <span className="text-[10px] text-muted-foreground">{f.size_bytes}b</span>
              </button>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <input value={pathInput} onChange={(e) => setPathInput(e.target.value)} placeholder="caminho/do/arquivo.ts"
          className="mb-2 w-full rounded-md border border-border bg-background px-3 py-2 text-xs font-mono" />
        <textarea value={content} onChange={(e) => setContent(e.target.value)} rows={14}
          className="w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-[11px]"
          placeholder="Conteúdo…" />
        <div className="mt-2 flex gap-2">
          <button onClick={() => pathInput && save.mutate()} disabled={!pathInput || save.isPending}
            className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50">
            {save.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />} Salvar
          </button>
          {selected && (
            <button onClick={() => confirm("Excluir arquivo?") && rm.mutate(selected)}
              className="flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs text-red-400 hover:bg-accent/10">
              <Trash2 className="size-3.5" /> Excluir
            </button>
          )}
        </div>
      </Card>
    </div>
  );
}

// ==================== Memory ====================

function MemoryTab({ project }: { project: any }) {
  const qc = useQueryClient();
  const list = useServerFn(boltListMemory);
  const write = useServerFn(boltWriteMemory);
  const { data: rows = [] } = useQuery({
    queryKey: ["bolt.memory", project.id],
    queryFn: () => list({ data: { project_id: project.id } }),
  });
  const [key, setKey] = useState("");
  const [value, setValue] = useState("");
  const [kind, setKind] = useState("context");

  const m = useMutation({
    mutationFn: () => {
      let v: unknown = value;
      try { v = JSON.parse(value); } catch { /* mantém string */ }
      return write({ data: { project_id: project.id, key, value: v, kind } });
    },
    onSuccess: () => { toast.success("Memória salva"); setKey(""); setValue(""); qc.invalidateQueries({ queryKey: ["bolt.memory", project.id] }); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="flex flex-col gap-3">
      <Card>
        <p className="mb-2 text-xs font-semibold">Nova entrada</p>
        <div className="grid gap-2">
          <div className="grid grid-cols-2 gap-2">
            <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="chave" className="rounded-md border border-border bg-background px-3 py-2 text-xs" />
            <select value={kind} onChange={(e) => setKind(e.target.value)} className="rounded-md border border-border bg-background px-2 py-2 text-xs">
              <option value="context">context</option>
              <option value="architecture">architecture</option>
              <option value="history">history</option>
              <option value="fix">fix</option>
              <option value="deploy">deploy</option>
            </select>
          </div>
          <textarea value={value} onChange={(e) => setValue(e.target.value)} rows={4} placeholder="valor (texto ou JSON)"
            className="rounded-md border border-border bg-background px-3 py-2 text-xs font-mono" />
          <button onClick={() => key && m.mutate()} disabled={!key || m.isPending}
            className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50">Salvar</button>
        </div>
      </Card>
      {rows.map((r: any) => (
        <Card key={r.id}>
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold">{r.key}</p>
            <StatusPill status={r.kind} />
          </div>
          <pre className="mt-1 max-h-40 overflow-auto text-[10px] text-muted-foreground">{JSON.stringify(r.value, null, 2)}</pre>
        </Card>
      ))}
    </div>
  );
}

// ==================== Actions ====================

function ActionsTab({ project }: { project: any }) {
  const qc = useQueryClient();
  const list = useServerFn(boltListActions);
  const dispatch = useServerFn(boltDispatchAction);
  const { data: rows = [] } = useQuery({
    queryKey: ["bolt.actions", project.id],
    queryFn: () => list({ data: { project_id: project.id } }),
    refetchInterval: 3000,
  });

  const [kind, setKind] = useState<BoltActionKind>("run_command");
  const [payloadStr, setPayloadStr] = useState('{"command":"echo","args":["olá"]}');

  const m = useMutation({
    mutationFn: () => {
      let payload: any = {};
      try { payload = JSON.parse(payloadStr); } catch { throw new Error("payload deve ser JSON"); }
      return dispatch({ data: { project_id: project.id, kind, payload, source: "manual" } });
    },
    onSuccess: (r: any) => { toast.success(`Ação ${r.status}`); qc.invalidateQueries({ queryKey: ["bolt.actions", project.id] }); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="flex flex-col gap-3">
      <Card>
        <p className="mb-2 text-xs font-semibold">Disparar ação</p>
        <div className="grid gap-2">
          <select value={kind} onChange={(e) => setKind(e.target.value as BoltActionKind)}
            className="rounded-md border border-border bg-background px-2 py-2 text-xs">
            {ACTION_KINDS.map((k) => <option key={k.value} value={k.value}>{k.group} · {k.label}</option>)}
          </select>
          <textarea value={payloadStr} onChange={(e) => setPayloadStr(e.target.value)} rows={5}
            className="rounded-md border border-border bg-background px-3 py-2 font-mono text-[11px]" />
          <button onClick={() => m.mutate()} disabled={m.isPending}
            className="flex items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50">
            {m.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />} Executar
          </button>
        </div>
      </Card>
      {rows.map((a: any) => (
        <Card key={a.id}>
          <div className="flex items-center justify-between">
            <p className="text-xs font-mono">{a.kind}</p>
            <StatusPill status={a.status} />
          </div>
          <p className="mt-1 text-[10px] text-muted-foreground">{new Date(a.created_at).toLocaleString("pt-BR")}</p>
          {a.error && <p className="mt-1 text-[11px] text-red-400">{a.error}</p>}
        </Card>
      ))}
    </div>
  );
}

// ==================== Logs ====================

function LogsTab({ project }: { project: any }) {
  const listActions = useServerFn(boltListActions);
  const getLogs = useServerFn(boltGetActionLogs);
  const { data: actions = [] } = useQuery({
    queryKey: ["bolt.actions", project.id],
    queryFn: () => listActions({ data: { project_id: project.id, limit: 30 } }),
  });
  const [selected, setSelected] = useState<string | null>(null);
  const { data: logs = [] } = useQuery({
    queryKey: ["bolt.logs", selected],
    queryFn: () => selected ? getLogs({ data: { action_id: selected } }) : Promise.resolve([]),
    enabled: !!selected,
    refetchInterval: selected ? 2000 : false,
  });

  return (
    <div className="flex flex-col gap-3">
      <Card>
        <p className="mb-2 text-xs font-semibold">Selecionar ação</p>
        <select value={selected ?? ""} onChange={(e) => setSelected(e.target.value || null)}
          className="w-full rounded-md border border-border bg-background px-2 py-2 text-xs">
          <option value="">—</option>
          {actions.map((a: any) => <option key={a.id} value={a.id}>{a.kind} · {a.status} · {new Date(a.created_at).toLocaleTimeString("pt-BR")}</option>)}
        </select>
      </Card>
      <Card>
        <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap font-mono text-[10px]">
          {logs.length === 0 ? (selected ? "sem logs ainda…" : "escolha uma ação") : logs.map((l: any) => `[${l.stream}] ${l.chunk}`).join("")}
        </pre>
      </Card>
    </div>
  );
}

// ==================== Runners ====================

function RunnersTab() {
  const qc = useQueryClient();
  const list = useServerFn(boltListRunners);
  const upsert = useServerFn(boltUpsertRunner);
  const del = useServerFn(boltDeleteRunner);
  const ping = useServerFn(boltPingRunner);
  const { data: rows = [] } = useQuery({ queryKey: ["bolt.runners"], queryFn: () => list() });

  const [name, setName] = useState("nexus900");
  const [url, setUrl] = useState("https://runner.nexus900.duckdns.org");
  const [secretName, setSecretName] = useState("NEXUS_RUNNER_TOKEN");

  const m = useMutation({
    mutationFn: () => upsert({ data: { name, base_url: url, auth_secret_name: secretName, enabled: true } }),
    onSuccess: () => { toast.success("Runner salvo"); qc.invalidateQueries({ queryKey: ["bolt.runners"] }); },
    onError: (e: any) => toast.error(e.message),
  });
  const rm = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["bolt.runners"] }),
  });
  const doPing = useMutation({
    mutationFn: (id: string) => ping({ data: { id } }),
    onSuccess: (r: any) => { toast[r.ok ? "success" : "error"](r.ok ? `online v${r.info?.version}` : r.error); qc.invalidateQueries({ queryKey: ["bolt.runners"] }); },
  });

  return (
    <div className="flex flex-col gap-3">
      <Card className="border-yellow-500/30 bg-yellow-500/5">
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          <b className="text-primary">Runner ainda não instalado?</b> Rode na sua VPS <code className="text-primary">nexus900</code>:
        </p>
        <pre className="mt-2 overflow-auto rounded-md bg-background/50 p-2 text-[10px]">git clone &lt;repo&gt; &amp;&amp; sudo bash nexus-runner/install.sh</pre>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Depois exponha a porta 8787 via Cloudflare Tunnel (ex.: <code>runner.nexus900.duckdns.org</code>), configure o secret <code className="text-primary">NEXUS_RUNNER_TOKEN</code> aqui e na VPS, e cadastre abaixo.
        </p>
      </Card>

      <Card>
        <p className="mb-2 text-xs font-semibold">Cadastrar runner</p>
        <div className="grid gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="nome" className="rounded-md border border-border bg-background px-3 py-2 text-xs" />
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" className="rounded-md border border-border bg-background px-3 py-2 text-xs font-mono" />
          <input value={secretName} onChange={(e) => setSecretName(e.target.value)} placeholder="Nome do secret" className="rounded-md border border-border bg-background px-3 py-2 text-xs font-mono" />
          <button onClick={() => m.mutate()} disabled={m.isPending}
            className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50">Salvar</button>
        </div>
      </Card>

      {rows.map((r: any) => (
        <Card key={r.id}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold">{r.name}</p>
              <p className="font-mono text-[10px] text-muted-foreground">{r.base_url}</p>
            </div>
            <StatusPill status={r.status} />
          </div>
          {r.last_error && <p className="mt-1 text-[10px] text-red-400">{r.last_error}</p>}
          <div className="mt-2 flex gap-2">
            <button onClick={() => doPing.mutate(r.id)}
              className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] hover:bg-accent/10">
              <RefreshCw className="size-3" /> Testar
            </button>
            <button onClick={() => confirm("Remover?") && rm.mutate(r.id)}
              className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-red-400 hover:bg-accent/10">
              <Trash2 className="size-3" /> Remover
            </button>
          </div>
        </Card>
      ))}
    </div>
  );
}

// ==================== Terminal / Build / Preview / Deploy / Git ====================

function RunActionCard({ project, kind, title, help }: { project: any; kind: BoltActionKind; title: string; help: string }) {
  const qc = useQueryClient();
  const dispatch = useServerFn(boltDispatchAction);
  const [manager, setManager] = useState("npm");
  const [script, setScript] = useState(kind === "run_build" ? "build" : kind === "run_preview" ? "preview" : "test");
  const m = useMutation({
    mutationFn: () => dispatch({ data: { project_id: project.id, kind, payload: { manager, script } } }),
    onSuccess: (r: any) => { toast[r.status === "failed" ? "error" : "success"](`${title}: ${r.status}`); qc.invalidateQueries({ queryKey: ["bolt.actions", project.id] }); },
    onError: (e: any) => toast.error(e.message),
  });

  if (!project.runner_id) return <RunnerRequired title={title} project={project} />;

  return (
    <Card>
      <p className="text-sm font-semibold">{title}</p>
      <p className="mt-1 text-[11px] text-muted-foreground">{help}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <select value={manager} onChange={(e) => setManager(e.target.value)} className="rounded-md border border-border bg-background px-2 py-2 text-xs">
          <option value="npm">npm</option><option value="pnpm">pnpm</option><option value="bun">bun</option>
        </select>
        <input value={script} onChange={(e) => setScript(e.target.value)} className="rounded-md border border-border bg-background px-3 py-2 text-xs font-mono" />
      </div>
      <button onClick={() => m.mutate()} disabled={m.isPending}
        className="mt-3 flex items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50">
        {m.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />} Executar
      </button>
    </Card>
  );
}

function DeployTab({ project }: { project: any }) {
  const qc = useQueryClient();
  const dispatch = useServerFn(boltDispatchAction);
  const [target, setTarget] = useState<"docker"|"vercel"|"cloudflare">("docker");
  const m = useMutation({
    mutationFn: () => dispatch({ data: { project_id: project.id, kind: "deploy_project", payload: { target } } }),
    onSuccess: (r: any) => { toast[r.status === "failed" ? "error" : "success"](`Deploy: ${r.status}`); qc.invalidateQueries({ queryKey: ["bolt.actions", project.id] }); },
  });
  if (!project.runner_id) return <RunnerRequired title="Deploy" project={project} />;
  return (
    <Card>
      <p className="text-sm font-semibold">Deploy</p>
      <select value={target} onChange={(e) => setTarget(e.target.value as any)}
        className="mt-2 w-full rounded-md border border-border bg-background px-2 py-2 text-xs">
        <option value="docker">Docker</option><option value="vercel">Vercel</option><option value="cloudflare">Cloudflare Workers</option>
      </select>
      <button onClick={() => m.mutate()} disabled={m.isPending}
        className="mt-3 flex items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50">
        {m.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Rocket className="size-3.5" />} Deploy
      </button>
    </Card>
  );
}

function GitTab({ project }: { project: any }) {
  const qc = useQueryClient();
  const dispatch = useServerFn(boltDispatchAction);
  const [message, setMessage] = useState("update via nexus");
  const [branch, setBranch] = useState("main");
  const run = (kind: BoltActionKind, payload: any) =>
    dispatch({ data: { project_id: project.id, kind, payload } })
      .then((r: any) => { toast[r.status === "failed" ? "error" : "success"](`${kind}: ${r.status}`); qc.invalidateQueries({ queryKey: ["bolt.actions", project.id] }); });
  if (!project.runner_id) return <RunnerRequired title="Git" project={project} />;
  return (
    <Card>
      <p className="text-sm font-semibold">Git</p>
      <div className="mt-2 grid gap-2">
        <input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="mensagem" className="rounded-md border border-border bg-background px-3 py-2 text-xs" />
        <input value={branch} onChange={(e) => setBranch(e.target.value)} placeholder="branch" className="rounded-md border border-border bg-background px-3 py-2 text-xs font-mono" />
        <div className="grid grid-cols-3 gap-2">
          <button onClick={() => run("commit_git", { message })} className="rounded-md border border-border px-2 py-1.5 text-[11px] hover:bg-accent/10">commit</button>
          <button onClick={() => run("push_git", { branch })} className="rounded-md border border-border px-2 py-1.5 text-[11px] hover:bg-accent/10">push</button>
          <button onClick={() => run("pull_git", { branch })} className="rounded-md border border-border px-2 py-1.5 text-[11px] hover:bg-accent/10">pull</button>
        </div>
        <p className="text-[10px] text-muted-foreground">Git push exige credenciais configuradas no runner (SSH key ou credential helper).</p>
      </div>
    </Card>
  );
}

function TerminalTab({ project }: { project: any }) {
  if (!project.runner_id) return <RunnerRequired title="Terminal" project={project} />;
  return (
    <Card>
      <p className="text-sm font-semibold">Terminal</p>
      <p className="mt-1 text-[11px] text-muted-foreground">
        WebSocket direto no runner. Use um cliente xterm (ex.: <code>wscat</code>) apontando para:
      </p>
      <pre className="mt-2 overflow-auto rounded-md bg-background/50 p-2 text-[10px]">
{`wss://<runner>/terminal?project_id=${project.id}
Authorization: Bearer <NEXUS_RUNNER_TOKEN>`}
      </pre>
      <p className="mt-2 text-[11px] text-muted-foreground">Terminal embutido via xterm.js será liberado após instalação do pacote no cliente; por ora, ações não interativas devem ser disparadas pela aba <b>Ações</b> (kind <code>run_command</code>).</p>
    </Card>
  );
}

function RunnerRequired({ title, project }: { title: string; project: any }) {
  return (
    <Card className="border-orange-500/30 bg-orange-500/5">
      <div className="flex items-center gap-2">
        <AlertTriangle className="size-4 text-orange-400" />
        <p className="text-sm font-semibold">{title} requer runner</p>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">
        O projeto <b>{project.name}</b> ainda não tem runner atribuído. Cadastre em <b>Runners</b> e associe-o ao projeto em <b>Projetos → editar</b>.
      </p>
    </Card>
  );
}
