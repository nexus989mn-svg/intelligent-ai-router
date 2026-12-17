// IA → OmniRoute, provedores, catálogo de modelos (com testes reais), especialidades e consumo.
// Só modelos GRATUITOS podem ser escolhidos para as especialidades.
import { ResourcesPanel } from "./ResourcesPanel";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Activity,
  Gauge,
  BrainCircuit,
  CheckCircle2,
  CircleDashed,
  Cloud,
  FlaskConical,
  Layers,
  Loader2,
  Network,
  RefreshCw,
  Search,
  Server,
  Sparkles,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import {
  aiCatalog,
  aiDiscover,
  aiOverview,
  aiSaveRoute,
  aiTestModel,
  aiUsage,
  aiWakeOmniRoute,
} from "@/lib/nexus/ai.functions";
import { CAPABILITY_LABEL, type Capability, type SpecialtyId } from "@/lib/nexus/ai/specialties";
import { isFreeModel } from "@/lib/nexus/ai/capabilities";
import { EmptyState, Meter, Panel, StatTile, StatusDot, providerTone } from "./ui-kit";

type Tab = "panel" | "omni" | "providers" | "models" | "specialties" | "usage";
const TABS: { id: Tab; label: string; icon: any }[] = [
  { id: "panel", label: "Painel", icon: Gauge },
  { id: "specialties", label: "Especialidades", icon: Sparkles },
  { id: "models", label: "Modelos", icon: Layers },
  { id: "providers", label: "Provedores", icon: Network },
  { id: "omni", label: "OmniRoute", icon: Cloud },
  { id: "usage", label: "Consumo", icon: Activity },
];

const CAP_SHORT: Partial<Record<Capability, string>> = {
  chat: "Chat",
  code: "Código",
  reasoning: "Raciocínio",
  vision: "Visão",
  tools: "Ferramentas",
  image_gen: "Imagem",
  video_gen: "Vídeo",
  tts: "Voz",
  stt: "Transcrição",
  voice_clone: "Clone",
  embeddings: "Embeddings",
};

function CapBadge({ cap, source }: { cap: string; source: string }) {
  const cls =
    source === "teste"
      ? "border-[oklch(0.74_0.17_150/0.4)] text-[oklch(0.8_0.16_150)]"
      : source === "metadados"
        ? "border-primary/40 text-primary"
        : "border-white/10 text-muted-foreground";
  return (
    <span
      title={
        source === "teste"
          ? "Confirmado por teste"
          : source === "metadados"
            ? "Informado pelo provedor"
            : "Estimado pelo nome (não testado)"
      }
      className={`rounded-full border px-1.5 py-0.5 text-[10px] ${cls}`}
    >
      {CAP_SHORT[cap as Capability] ?? cap}
      {source === "teste" ? " ✓" : source === "estimado" ? "?" : ""}
    </span>
  );
}

export function AiCenterPanel() {
  const [tab, setTab] = useState<Tab>("panel");
  const overviewFn = useServerFn(aiOverview);
  const overview = useQuery({ queryKey: ["ai-overview"], queryFn: () => overviewFn() });
  const o = overview.data;

  return (
    <div className="space-y-4">
      {o && !o.tablesReady && (
        <div className="nx-card flex items-start gap-3 border-[var(--color-warning)]/40 p-4 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-[var(--color-warning)]" />
          <div>
            <p className="font-semibold">Falta rodar o SQL desta atualização</p>
            <p className="text-xs text-muted-foreground">
              Cole o arquivo <code>20261216210000_nexus_ai_center_security_lab.sql</code> no editor
              SQL do Lovable. Até lá a fila continua funcionando como antes; só esta tela fica
              limitada.
            </p>
          </div>
        </div>
      )}
      <div className="flex gap-1 overflow-x-auto rounded-xl border border-white/10 bg-black/20 p-1 text-xs">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 ${tab === t.id ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"}`}
          >
            <t.icon className="size-3.5" strokeWidth={1.75} />
            {t.label}
          </button>
        ))}
      </div>
      {overview.isLoading && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Carregando…
        </p>
      )}
      {overview.error && (
        <p className="text-sm text-destructive">{String((overview.error as Error).message)}</p>
      )}
      {tab === "panel" && <ResourcesPanel />}
      {o && tab === "specialties" && <SpecialtiesTab o={o} />}
      {o && tab === "models" && <ModelsTab o={o} />}
      {o && tab === "providers" && <ProvidersTab o={o} />}
      {o && tab === "omni" && <OmniTab o={o} />}
      {o && tab === "usage" && <UsageTab />}
    </div>
  );
}

type Overview = Awaited<ReturnType<typeof aiOverview>>;

function useCatalog() {
  const fn = useServerFn(aiCatalog);
  return useQuery({ queryKey: ["ai-catalog"], queryFn: () => fn({ data: {} }) });
}

/* ----------------------------- Especialidades ----------------------------- */
function SpecialtiesTab({ o }: { o: Overview }) {
  const catalog = useCatalog();
  const rows = (catalog.data?.rows ?? []) as any[];
  const routes = new Map((o.routes as any[]).map((r) => [r.specialty, r]));
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Escolha quem faz cada tarefa. Sem escolha, a Nexus usa a fila normal, como sempre. Se o
        escolhido falhar, tenta as alternativas e depois a fila.
      </p>
      <div className="grid gap-3 lg:grid-cols-2">
        {o.specialties.map((s) => (
          <SpecialtyCard
            key={s.id}
            s={s}
            route={routes.get(s.id)}
            catalog={rows}
            media={o.media as any[]}
          />
        ))}
      </div>
    </div>
  );
}

function SpecialtyCard({
  s,
  route,
  catalog,
  media,
}: {
  s: Overview["specialties"][number];
  route: any;
  catalog: any[];
  media: any[];
}) {
  const qc = useQueryClient();
  const save = useServerFn(aiSaveRoute);
  const options = useMemo(() => {
    if (s.source === "midia") {
      const fixed = media
        .filter((m) => m.kind === s.id)
        .map((m) => ({ value: `${m.provider_slug}|${m.model_id}`, label: m.label, tested: false }));
      // Imagem e narração também podem vir de modelos gratuitos do OmniRoute.
      const omni =
        s.id === "image" || s.id === "tts"
          ? catalog
              .filter(
                (m) =>
                  m.provider_slug === "omniroute" &&
                  m.caps?.[s.needs] &&
                  isFreeModel(m.provider_slug, m.model_id, m.free),
              )
              .map((m) => ({
                value: `omniroute|${m.model_id}`,
                label: `OmniRoute · ${m.model_id}`,
                tested: false,
              }))
          : [];
      return [...fixed, ...omni];
    }
    return catalog
      .filter((m) => s.id !== "stt" || ["groq", "omniroute"].includes(m.provider_slug))
      .filter((m) => m.caps?.[s.needs] && isFreeModel(m.provider_slug, m.model_id, m.free))
      .sort((a, b) => {
        const rank = (x: any) =>
          x.caps?.[s.needs] === "teste" ? 0 : x.caps?.[s.needs] === "metadados" ? 1 : 2;
        return rank(a) - rank(b) || a.provider_slug.localeCompare(b.provider_slug);
      })
      .map((m) => ({
        value: `${m.provider_slug}|${m.model_id}`,
        label: `${m.provider_slug} · ${m.model_id}${m.caps?.[s.needs] === "teste" ? " ✓" : m.caps?.[s.needs] === "estimado" ? " (não testado)" : ""}`,
        tested: m.caps?.[s.needs] === "teste",
      }));
  }, [catalog, media, s]);
  const initial = route
    ? [
        `${route.provider_slug}|${route.model_id}`,
        ...(route.fallbacks ?? []).map((f: any) => `${f.provider_slug}|${f.model_id}`),
      ]
    : [];
  const [picks, setPicks] = useState<string[]>([
    initial[0] ?? "",
    initial[1] ?? "",
    initial[2] ?? "",
  ]);
  const m = useMutation({
    mutationFn: async (values: string[]) => {
      const [main, ...rest] = values.filter(Boolean);
      const split = (v: string) => {
        const i = v.indexOf("|");
        return { provider_slug: v.slice(0, i), model_id: v.slice(i + 1) };
      };
      return save({
        data: {
          specialty: s.id as SpecialtyId,
          ...(main ? split(main) : { provider_slug: "", model_id: "" }),
          fallbacks: rest.map(split),
          enabled: true,
        },
      });
    },
    onSuccess: () => {
      toast.success(`${s.label}: salvo`);
      qc.invalidateQueries({ queryKey: ["ai-overview"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Não deu para salvar"),
  });
  const set = (i: number, v: string) => setPicks((p) => p.map((x, k) => (k === i ? v : x)));
  return (
    <div className="nx-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-sm font-semibold">
            <StatusDot tone={route ? "ok" : "default"} />
            {s.label}
          </p>
          <p className="text-[11px] text-muted-foreground">{s.hint}</p>
        </div>
        <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-muted-foreground">
          {route ? "escolhido" : "fila normal"}
        </span>
      </div>
      <p className="mt-1 text-[10.5px] text-muted-foreground">Vale para: {s.appliesTo}</p>
      {options.length === 0 ? (
        <p className="mt-3 text-[11px] text-muted-foreground">
          {s.source === "texto"
            ? "Nenhum modelo com essa capacidade no catálogo. Atualize os modelos na aba Modelos."
            : "Nenhum modelo desse tipo na fila de mídia."}
        </p>
      ) : (
        <div className="mt-3 grid gap-2">
          {["Principal", "Alternativa 1", "Alternativa 2"].map((label, i) =>
            i > 0 && !picks[i - 1] ? null : (
              <label key={label} className="grid gap-1 text-[11px] text-muted-foreground">
                {label}
                <select
                  value={picks[i]}
                  onChange={(e) => set(i, e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-black/30 px-2 py-2 text-xs text-foreground"
                >
                  <option value="">{i === 0 ? "— fila normal —" : "— nenhuma —"}</option>
                  {options.map((op) => (
                    <option key={op.value} value={op.value}>
                      {op.label}
                    </option>
                  ))}
                </select>
              </label>
            ),
          )}
          <div className="flex gap-2 pt-1">
            <button
              onClick={() => m.mutate(picks)}
              disabled={m.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
            >
              {m.isPending && <Loader2 className="size-3 animate-spin" />}
              Salvar
            </button>
            {route && (
              <button
                onClick={() => {
                  setPicks(["", "", ""]);
                  m.mutate(["", "", ""]);
                }}
                className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-muted-foreground hover:bg-white/5"
              >
                Voltar para a fila normal
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* --------------------------------- Modelos -------------------------------- */
function ModelsTab({ o }: { o: Overview }) {
  const qc = useQueryClient();
  const catalog = useCatalog();
  const discover = useServerFn(aiDiscover);
  const test = useServerFn(aiTestModel);
  const [q, setQ] = useState("");
  const [cap, setCap] = useState<string>("");
  const [prov, setProv] = useState<string>("");
  const [showPaid, setShowPaid] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const rows = (catalog.data?.rows ?? []) as any[];
  const filtered = rows.filter((m) => {
    const free = isFreeModel(m.provider_slug, m.model_id, m.free);
    if (!showPaid && !free) return false;
    if (prov && m.provider_slug !== prov) return false;
    if (cap && !m.caps?.[cap]) return false;
    if (q && !`${m.model_id} ${m.name}`.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });
  const disc = useMutation({
    mutationFn: (slug?: string) => discover({ data: { slug } }),
    onSuccess: (r) => {
      const ok = r.results.filter((x) => x.ok);
      const bad = r.results.filter((x) => !x.ok);
      if (ok.length)
        toast.success(
          `Modelos atualizados: ${ok.map((x) => `${x.slug} (${x.models})`).join(", ")}`,
        );
      bad.forEach((x) => toast.error(`${x.slug}: ${x.error}`));
      qc.invalidateQueries({ queryKey: ["ai-catalog"] });
      qc.invalidateQueries({ queryKey: ["ai-overview"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const runTest = async (m: any, t: "chat" | "code" | "tools" | "vision") => {
    setBusy(`${m.provider_slug}|${m.model_id}|${t}`);
    try {
      const r = await test({ data: { slug: m.provider_slug, model: m.model_id, test: t } });
      if (r.ok) toast.success(`${m.model_id}: ${t} confirmado (${r.ms} ms)`);
      else toast.error(`${m.model_id}: ${t} falhou — ${r.error ?? r.reason}`);
      qc.invalidateQueries({ queryKey: ["ai-catalog"] });
    } finally {
      setBusy(null);
    }
  };
  const providersWithModels = [...new Set(rows.map((m) => m.provider_slug))];
  const freeCount = rows.filter((m) => isFreeModel(m.provider_slug, m.model_id, m.free)).length;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Layers} label="No catálogo" value={rows.length} />
        <StatTile icon={Sparkles} label="Liberados" value={freeCount} tone="ok" />
        <StatTile
          icon={CheckCircle2}
          label="Com teste"
          value={rows.filter((m) => Object.values(m.caps ?? {}).includes("teste")).length}
        />
        <StatTile icon={Server} label="Provedores" value={providersWithModels.length} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => disc.mutate(undefined)}
          disabled={disc.isPending}
          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
        >
          {disc.isPending ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <RefreshCw className="size-3.5" />
          )}
          Atualizar modelos dos provedores ligados
        </button>
        <label className="flex min-w-[160px] flex-1 items-center gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2">
          <Search className="size-3.5 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar modelo"
            className="w-full bg-transparent text-xs outline-none"
          />
        </label>
        <select
          value={prov}
          onChange={(e) => setProv(e.target.value)}
          className="rounded-xl border border-white/10 bg-black/30 px-2 py-2 text-xs"
        >
          <option value="">Todos os provedores</option>
          {providersWithModels.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <select
          value={cap}
          onChange={(e) => setCap(e.target.value)}
          className="rounded-xl border border-white/10 bg-black/30 px-2 py-2 text-xs"
        >
          <option value="">Qualquer capacidade</option>
          {Object.entries(CAPABILITY_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <input
            type="checkbox"
            checked={showPaid}
            onChange={(e) => setShowPaid(e.target.checked)}
          />
          mostrar pagos (só para consulta)
        </label>
      </div>
      <p className="text-[10.5px] text-muted-foreground">
        <span className="text-[oklch(0.8_0.16_150)]">✓</span> confirmado por teste ·{" "}
        <span className="text-primary">dourado</span> informado pelo provedor · <b>?</b> estimado
        pelo nome. Teste antes de escolher para uma especialidade.
      </p>
      {catalog.data?.error === "tables" ? (
        <EmptyState icon={Layers} title="Rode o SQL da atualização para guardar o catálogo" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Layers}
          title={rows.length ? "Nenhum modelo neste filtro" : "Catálogo vazio"}
          hint={
            rows.length
              ? undefined
              : "Toque em “Atualizar modelos” para buscar a lista de cada provedor."
          }
        />
      ) : (
        <ul className="grid gap-2 lg:grid-cols-2">
          {filtered.slice(0, 200).map((m) => {
            const free = isFreeModel(m.provider_slug, m.model_id, m.free);
            return (
              <li
                key={`${m.provider_slug}|${m.model_id}`}
                className="rounded-xl border border-white/[0.07] bg-black/25 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-xs">{m.model_id}</p>
                    <p className="text-[10.5px] text-muted-foreground">
                      {m.provider_slug}
                      {m.context ? ` · ${Math.round(m.context / 1000)}k contexto` : ""}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ${free ? "bg-[oklch(0.74_0.17_150/0.12)] text-[oklch(0.8_0.16_150)]" : "bg-destructive/10 text-destructive"}`}
                  >
                    {free ? "liberado" : "bloqueado"}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {Object.entries(m.caps ?? {}).map(([c, src]) => (
                    <CapBadge key={c} cap={c} source={String(src)} />
                  ))}
                </div>
                {free && (m.caps?.chat || m.caps?.code || m.caps?.vision) && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {(["chat", "code", "tools", "vision"] as const).map((t) => {
                      const v = m.verified?.[t];
                      const k = `${m.provider_slug}|${m.model_id}|${t}`;
                      return (
                        <button
                          key={t}
                          onClick={() => runTest(m, t)}
                          disabled={busy !== null}
                          title={
                            v
                              ? `${v.ok ? "passou" : "falhou"} em ${new Date(v.at).toLocaleString("pt-BR")}${v.error ? ` — ${v.error}` : ""}`
                              : "Testar de verdade"
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[10.5px] hover:bg-white/5 disabled:opacity-50"
                        >
                          {busy === k ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : v ? (
                            v.ok ? (
                              <CheckCircle2 className="size-3 text-[oklch(0.8_0.16_150)]" />
                            ) : (
                              <XCircle className="size-3 text-destructive" />
                            )
                          ) : (
                            <FlaskConical className="size-3 text-primary" />
                          )}
                          {CAP_SHORT[t]}
                        </button>
                      );
                    })}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {filtered.length > 200 && (
        <p className="text-center text-[11px] text-muted-foreground">
          Mostrando 200 de {filtered.length}. Use a busca ou os filtros.
        </p>
      )}
    </div>
  );
}

/* ------------------------------- Provedores ------------------------------- */
function ProvidersTab({ o }: { o: Overview }) {
  const qc = useQueryClient();
  const discover = useServerFn(aiDiscover);
  const disc = useMutation({
    mutationFn: (slug: string) => discover({ data: { slug } }),
    onSuccess: (r) => {
      r.results.forEach((x) =>
        x.ok
          ? toast.success(`${x.slug}: ${x.models} modelos`)
          : toast.error(`${x.slug}: ${x.error}`),
      );
      qc.invalidateQueries({ queryKey: ["ai-catalog"] });
      qc.invalidateQueries({ queryKey: ["ai-overview"] });
    },
  });
  return (
    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {(o.providers as any[]).map((p) => {
        const counts = (o.catalogCounts as any)[p.slug];
        const free = isFreeModel(p.slug, "", null);
        return (
          <li key={p.slug} className={`nx-card p-4 ${p.enabled ? "" : "opacity-70"}`}>
            <p className="flex items-center gap-2 text-sm font-semibold">
              <StatusDot tone={providerTone(p.status, p.enabled)} />
              <span className="truncate">{p.name}</span>
            </p>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
              <dt className="text-muted-foreground">Integração</dt>
              <dd>{p.type}</dd>
              <dt className="text-muted-foreground">Autenticação</dt>
              <dd>{p.auth}</dd>
              <dt className="text-muted-foreground">Chave</dt>
              <dd
                className={p.hasKey ? "text-[oklch(0.8_0.16_150)]" : "text-[var(--color-warning)]"}
              >
                {p.hasKey ? "cadastrada" : `falta ${p.secret_name}`}
              </dd>
              <dt className="text-muted-foreground">Plano</dt>
              <dd>
                {p.slug === "openrouter"
                  ? "só modelos :free"
                  : p.slug === "omniroute"
                    ? "só modelos free"
                    : free
                      ? "liberado"
                      : "bloqueado"}
              </dd>
              <dt className="text-muted-foreground">Status</dt>
              <dd>{p.enabled ? p.status : "desligado"}</dd>
              <dt className="text-muted-foreground">Modelos</dt>
              <dd>{counts ? `${counts.total} (${counts.tested} testados)` : "—"}</dd>
            </dl>
            {p.last_error && (
              <p className="mt-2 line-clamp-2 break-all text-[10.5px] text-destructive/90">
                {p.last_error}
              </p>
            )}
            <button
              onClick={() => disc.mutate(p.slug)}
              disabled={disc.isPending}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs hover:bg-white/5 disabled:opacity-50"
            >
              {disc.isPending && disc.variables === p.slug ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <RefreshCw className="size-3 text-primary" />
              )}
              Buscar modelos e testar conexão
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/* -------------------------------- OmniRoute ------------------------------- */
function OmniTab({ o }: { o: Overview }) {
  const qc = useQueryClient();
  const wake = useServerFn(aiWakeOmniRoute);
  const discover = useServerFn(aiDiscover);
  const omni = o.omni;
  const row = (o.providers as any[]).find((p) => p.slug === "omniroute");
  const w = useMutation({
    mutationFn: () => wake(),
    onSuccess: (r) =>
      r.awake
        ? toast.success(`OmniRoute respondeu em ${r.ms} ms`)
        : toast.message("Sinal enviado. Se ele estava dormindo, leva 60–90 s para acordar."),
  });
  const d = useMutation({
    mutationFn: () => discover({ data: { slug: "omniroute" } }),
    onSuccess: (r) => {
      const x = r.results[0];
      if (!x) toast.error("Rode o SQL da atualização: o OmniRoute ainda não está cadastrado.");
      else if (x.ok) toast.success(`OmniRoute: ${x.models} modelos no catálogo`);
      else toast.error(`OmniRoute: ${x.error}`);
      qc.invalidateQueries({ queryKey: ["ai-catalog"] });
      qc.invalidateQueries({ queryKey: ["ai-overview"] });
    },
  });
  const steps = [
    { ok: Boolean(row), label: "Cadastrado na Nexus", hint: "vem do SQL da atualização" },
    {
      ok: Boolean(omni.baseUrl) && !omni.localhost,
      label: "NEXUS_AI_BASE_URL",
      hint: omni.localhost
        ? "localhost não funciona: use o endereço público"
        : (omni.baseUrl ?? "endereço público do seu OmniRoute (Fly.io, VPS…)"),
    },
    {
      ok: omni.hasKey,
      label: "NEXUS_AI_API_KEY",
      hint: "chave criada no painel do OmniRoute (API Keys)",
    },
    {
      ok: Boolean(omni.defaultModel),
      label: "NEXUS_AI_DEFAULT_MODEL (opcional)",
      hint:
        omni.defaultModel ||
        "ex.: auto/coding:free. Sem ele, o OmniRoute só é usado pelas especialidades.",
    },
    {
      ok: Boolean(row?.enabled),
      label: "Ligado na fila",
      hint: "ligue em Funções → Provedores depois de testar",
    },
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Configuração" icon={Cloud}>
        <ul className="space-y-2">
          {steps.map((s) => (
            <li key={s.label} className="flex items-start gap-2 text-xs">
              {s.ok ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[oklch(0.8_0.16_150)]" />
              ) : (
                <CircleDashed className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              )}
              <div className="min-w-0">
                <p className="font-medium">{s.label}</p>
                <p className="break-all text-[11px] text-muted-foreground">{s.hint}</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            onClick={() => w.mutate()}
            disabled={!omni.configured || w.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs hover:bg-white/5 disabled:opacity-40"
          >
            {w.isPending ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <Activity className="size-3 text-primary" />
            )}
            Acordar / testar conexão
          </button>
          <button
            onClick={() => d.mutate()}
            disabled={!omni.configured || d.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-40"
          >
            {d.isPending ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <RefreshCw className="size-3" />
            )}
            Buscar modelos do OmniRoute
          </button>
        </div>
      </Panel>
      <Panel title="Como funciona" icon={BrainCircuit}>
        <ul className="list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
          <li>
            O OmniRoute é <b>mais um provedor</b> da fila. Desligado ou dormindo, a Nexus usa o
            próximo.
          </li>
          <li>
            Ao abrir o chat, a Nexus manda um sinal para acordá-lo (só lista modelos, sem gastar
            nada).
          </li>
          <li>
            No OmniRoute valem os modelos marcados como free (ex.: <code>auto/coding:free</code>). O
            "auto" puro não é usado.
          </li>
          <li>Cada provedor conectado nele tem seus próprios limites.</li>
        </ul>
      </Panel>
    </div>
  );
}

/* --------------------------------- Consumo -------------------------------- */
function UsageTab() {
  const [days, setDays] = useState(7);
  const fn = useServerFn(aiUsage);
  const q = useQuery({ queryKey: ["ai-usage", days], queryFn: () => fn({ data: { days } }) });
  const u = q.data;
  const STATE: Record<string, { label: string; tone: "ok" | "warn" | "bad" | "default" }> = {
    ok: { label: "funcionando", tone: "ok" },
    sem_credito: { label: "sem crédito", tone: "bad" },
    sem_chave: { label: "chave com problema", tone: "bad" },
    limite: { label: "no limite", tone: "warn" },
    erro: { label: "com erro", tone: "warn" },
    sem_uso: { label: "sem uso", tone: "default" },
  };
  return (
    <div className="space-y-4">
      <div className="flex w-fit gap-1 rounded-xl border border-white/10 bg-black/20 p-1 text-xs">
        {[1, 7, 30].map((d) => (
          <button
            key={d}
            onClick={() => setDays(d)}
            className={`rounded-lg px-3 py-1.5 ${days === d ? "bg-primary/15 text-primary" : "text-muted-foreground"}`}
          >
            {d === 1 ? "24 h" : `${d} dias`}
          </button>
        ))}
      </div>
      {q.isLoading || !u ? (
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile icon={Activity} label="Chamadas" value={u.total.toLocaleString("pt-BR")} />
            <StatTile
              icon={CheckCircle2}
              label="Deram certo"
              value={u.ok.toLocaleString("pt-BR")}
              tone="ok"
            />
            <StatTile
              icon={XCircle}
              label="Falharam"
              value={u.fail.toLocaleString("pt-BR")}
              tone={u.fail ? "warn" : "default"}
            />
            <StatTile
              icon={Layers}
              label="Tokens (estimado)"
              value={u.estTokens.toLocaleString("pt-BR")}
            />
          </div>
          <p className="text-[11px] text-muted-foreground">
            Os provedores quase nunca informam o saldo, então o estado abaixo vem do último
            resultado de cada um ("sem crédito" aparece quando o provedor recusou por falta de
            saldo).
          </p>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <Panel title="Por modelo" icon={Layers}>
              {u.models.length === 0 ? (
                <EmptyState icon={Activity} title="Sem chamadas no período" />
              ) : (
                <ul className="space-y-2">
                  {u.models.slice(0, 25).map((m) => {
                    const rate = m.requests ? Math.round((m.ok / m.requests) * 100) : 0;
                    return (
                      <li key={`${m.provider_slug}|${m.model}`} className="text-xs">
                        <div className="flex justify-between gap-2">
                          <span className="min-w-0 truncate">
                            <b>{m.provider_slug}</b> · <span className="font-mono">{m.model}</span>
                          </span>
                          <span className="shrink-0 tabular-nums text-muted-foreground">
                            {m.requests} · {rate}%
                          </span>
                        </div>
                        <Meter
                          value={rate}
                          tone={rate >= 80 ? "ok" : rate >= 50 ? "warn" : "bad"}
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
            <div className="space-y-4">
              <Panel title="Créditos e limites" icon={Server}>
                <ul className="space-y-1.5">
                  {u.credits.map((c) => (
                    <li key={c.slug} className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex min-w-0 items-center gap-2">
                        <StatusDot tone={STATE[c.state].tone} />
                        <span className="truncate">{c.name}</span>
                      </span>
                      <span className="shrink-0 text-muted-foreground">{STATE[c.state].label}</span>
                    </li>
                  ))}
                </ul>
              </Panel>
              <Panel title="Por que falhou" icon={TriangleAlert}>
                {u.reasons.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Nenhuma falha no período.</p>
                ) : (
                  <ul className="space-y-1.5 text-xs">
                    {u.reasons.map((r) => (
                      <li key={r.reason} className="flex justify-between">
                        <span>{r.reason}</span>
                        <span className="tabular-nums text-muted-foreground">{r.count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
