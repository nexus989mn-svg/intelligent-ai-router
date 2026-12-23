// V44 — telas do painel próprio do membro. As mesmas telas servem para o admin olhar o painel de
// qualquer membro ("Ver painel"): com `userId`, tudo fica só para leitura.
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Clock,
  Copy,
  FolderKanban,
  Gauge,
  KeyRound,
  ListOrdered,
  Loader2,
  MessagesSquare,
  Plus,
  PlugZap,
  RefreshCw,
  ScrollText,
  Server,
  Sparkles,
  Trash2,
  XCircle,
  Zap,
} from "lucide-react";
import {
  panelApiKey,
  panelLogs,
  panelOverview,
  panelQueue,
  panelQueueSave,
  panelSkillAdopt,
  panelSkillSave,
  panelSkills,
  panelSkillToggle,
  panelTestProvider,
} from "@/lib/nexus/member-panel.functions";
import { EmptyState, HourlyBars, ms, Panel, StatTile } from "../ui-kit";

type Who = { userId?: string | null };
const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
const errText = (e: unknown) => String((e as any)?.message ?? e ?? "Falhou");

function Loading() {
  return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Carregando…</p>;
}
function Failed({ error }: { error: unknown }) {
  const m = errText(error);
  return (
    <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
      {m}
      {/relation|does not exist|schema cache|V44/i.test(m) ? <span className="mt-1 block text-[12px] text-muted-foreground">Rode o SQL da V44 no banco.</span> : null}
    </p>
  );
}
function ReadOnlyNote({ show }: { show: boolean }) {
  return show ? <p className="mb-2 rounded-lg border border-primary/25 bg-primary/[0.06] p-2 text-[12px]">Você está vendo o painel do membro. Só ele pode mudar.</p> : null;
}

// ------------------------------------------------------------------------------------------------
// Visão geral
// ------------------------------------------------------------------------------------------------
export function MemberDashboard({ userId }: Who) {
  const fn = useServerFn(panelOverview);
  const q = useQuery({ queryKey: ["panel-overview", userId ?? "me"], queryFn: () => fn({ data: { userId } }), refetchInterval: 30_000 });
  if (q.isLoading) return <Loading />;
  if (q.error) return <Failed error={q.error} />;
  const d = q.data!;
  const label = (id: string) => d.catalog.find((f) => f.id === id)?.label ?? id;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile icon={Activity} label="Chamadas hoje" value={d.today.total} hint={`${d.week.total} nos últimos 7 dias`} />
        <StatTile icon={CheckCircle2} label="Sucesso" value={d.today.successRate == null ? "—" : `${d.today.successRate}%`} tone={d.today.fail ? "warn" : "ok"} hint={`${d.today.fail} falha(s) hoje`} />
        <StatTile icon={Clock} label="Tempo médio" value={ms(d.today.avgLatency)} hint="respostas com sucesso" />
        <StatTile icon={Zap} label="Tokens (estim.)" value={d.today.tokens.toLocaleString("pt-BR")} hint="hoje" />
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <StatTile icon={ListOrdered} label="Fila" value={`${d.queue.active}/${d.queue.total}`} hint={d.queue.first ? `primeiro: ${d.queue.first}` : "nenhum provedor ainda"} />
        <StatTile icon={PlugZap} label="API" value={d.api ? `${d.api.prefix}…` : "—"} hint={d.api?.lastUsedAt ? `usada ${fmt(d.api.lastUsedAt)}` : "chave pronta na aba API"} />
        <StatTile icon={FolderKanban} label="Projetos e conversas" value={`${d.projects} · ${d.conversations}`} hint="projetos · conversas" />
      </div>
      <Panel title="Funções liberadas" icon={Sparkles}>
        <p className="text-[12px] text-muted-foreground">
          {d.member.features.length ? d.member.features.map(label).join(", ") : "Nenhuma função extra liberada ainda."}
          {d.member.houseAi ? " · IAs da extensão liberadas." : ""}
        </p>
      </Panel>
      <Panel title="Últimos erros" icon={XCircle}>
        {!d.recentErrors.length ? (
          <p className="text-sm text-muted-foreground">Nenhum erro nas últimas 24 horas.</p>
        ) : (
          <ul className="space-y-1.5 text-[12px]">
            {d.recentErrors.map((r: any) => (
              <li key={r.id} className="rounded-lg border border-white/[0.06] p-2">
                <b>{r.provider_slug}</b> <span className="text-muted-foreground">· {fmt(r.created_at)} · {r.http_status ?? ""}</span>
                <span className="block text-muted-foreground">{String(r.error ?? r.status).slice(0, 220)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// Monitoramento
// ------------------------------------------------------------------------------------------------
export function MemberMonitoring({ userId }: Who) {
  const fn = useServerFn(panelOverview);
  const q = useQuery({ queryKey: ["panel-overview", userId ?? "me"], queryFn: () => fn({ data: { userId } }), refetchInterval: 20_000 });
  if (q.isLoading) return <Loading />;
  if (q.error) return <Failed error={q.error} />;
  const d = q.data!;
  return (
    <div className="space-y-4">
      <Panel title="Chamadas por hora (24h)" icon={Activity}>
        {d.today.total ? <HourlyBars buckets={d.hourly} /> : <EmptyState icon={Activity} title="Sem chamadas nas últimas 24 horas" hint="Use o chat, a API ou um projeto e o uso aparece aqui." />}
      </Panel>
      <Panel title="Provedores (7 dias)" icon={Gauge}>
        {!d.week.providers.length ? (
          <p className="text-sm text-muted-foreground">Nenhum provedor usado ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead className="text-left text-muted-foreground">
                <tr><th className="py-1 pr-3">Provedor</th><th className="pr-3">Sucesso</th><th className="pr-3">Falhas</th><th className="pr-3">Tempo médio</th><th>Último erro</th></tr>
              </thead>
              <tbody>
                {d.week.providers.map((p) => (
                  <tr key={p.slug} className="border-t border-white/[0.05]">
                    <td className="py-1.5 pr-3 font-medium">{p.slug}</td>
                    <td className="pr-3">{p.ok}</td>
                    <td className={`pr-3 ${p.fail ? "text-destructive" : ""}`}>{p.fail}</td>
                    <td className="pr-3">{ms(p.avgLatency)}</td>
                    <td className="max-w-[260px] truncate text-muted-foreground" title={p.lastError ?? ""}>{p.lastError ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// Registros
// ------------------------------------------------------------------------------------------------
export function MemberLogs({ userId }: Who) {
  const fn = useServerFn(panelLogs);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const q = useQuery({ queryKey: ["panel-logs", userId ?? "me", onlyErrors], queryFn: () => fn({ data: { userId, onlyErrors, limit: 150 } }), refetchInterval: 20_000 });
  return (
    <Panel
      title="Registros das suas chamadas"
      icon={ScrollText}
      action={
        <label className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <input type="checkbox" checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} /> só erros
        </label>
      }
    >
      {q.isLoading ? <Loading /> : q.error ? <Failed error={q.error} /> : q.data?.error ? <Failed error={q.data.error} /> : !q.data?.rows.length ? (
        <EmptyState icon={ScrollText} title={onlyErrors ? "Nenhum erro" : "Nenhuma chamada ainda"} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead className="text-left text-muted-foreground">
              <tr><th className="py-1 pr-3">Quando</th><th className="pr-3">Provedor</th><th className="pr-3">Modelo</th><th className="pr-3">Tempo</th><th>Resultado</th></tr>
            </thead>
            <tbody>
              {q.data.rows.map((r: any) => (
                <tr key={r.id} className="border-t border-white/[0.05] align-top">
                  <td className="whitespace-nowrap py-1.5 pr-3">{fmt(r.created_at)}</td>
                  <td className="pr-3">{r.provider_slug}</td>
                  <td className="max-w-[180px] truncate pr-3 text-muted-foreground" title={r.model ?? ""}>{r.model ?? "—"}</td>
                  <td className="pr-3">{ms(r.latency_ms)}</td>
                  <td className={r.success ? "text-[oklch(0.8_0.16_150)]" : "text-destructive"}>
                    {r.success ? "ok" : `${r.http_status ?? ""} ${String(r.error ?? r.status ?? "erro").slice(0, 160)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

// ------------------------------------------------------------------------------------------------
// Provedores (com validar) e Fila (ordem, liga/desliga, modelo)
// ------------------------------------------------------------------------------------------------
const KIND: Record<string, string> = { chave: "sua chave", "extensão": "extensão (compartilhada)", gratuito: "gratuito sem chave" };

export function MemberProviders({ userId }: Who) {
  const fn = useServerFn(panelQueue);
  const testFn = useServerFn(panelTestProvider);
  const q = useQuery({ queryKey: ["panel-queue", userId ?? "me"], queryFn: () => fn({ data: { userId } }) });
  const [results, setResults] = useState<Record<string, { ok: boolean; text: string }>>({});
  const test = useMutation({
    mutationFn: (slug: string) => testFn({ data: { slug } }),
    onSuccess: (r, slug) => setResults((x) => ({ ...x, [slug]: { ok: r.ok, text: r.ok ? `respondeu em ${ms(r.latencyMs)} (${r.model})` : String(r.error) } })),
    onError: (e, slug) => setResults((x) => ({ ...x, [slug]: { ok: false, text: errText(e) } })),
  });
  if (q.isLoading) return <Loading />;
  if (q.error) return <Failed error={q.error} />;
  const self = q.data!.self;
  return (
    <Panel title="Provedores" icon={Server}>
      <ReadOnlyNote show={!self} />
      <p className="mb-3 text-[12px] text-muted-foreground">
        As IAs que você pode usar: as das suas chaves (Credenciais), os gratuitos sem chave e as da extensão, se o administrador liberar.
        "Validar" faz uma pergunta curta só para aquele provedor.
      </p>
      {!q.data!.rows.length ? (
        <EmptyState icon={Server} title="Nenhum provedor ainda" hint="Cadastre uma chave em Gateway IA → Credenciais (tem passo a passo)." />
      ) : (
        <ul className="space-y-2">
          {q.data!.rows.map((p) => (
            <li key={p.slug} className="rounded-lg border border-white/[0.07] p-2.5 text-[12px]">
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-sm">{p.name}</b>
                <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px]">{KIND[p.kind] ?? p.kind}{p.last4 ? ` ••••${p.last4}` : ""}</span>
                {!p.enabled ? <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] text-destructive">desligado na fila</span> : null}
                {self ? (
                  <button onClick={() => test.mutate(p.slug)} disabled={test.isPending && test.variables === p.slug} className="ml-auto inline-flex items-center gap-1 text-primary">
                    {test.isPending && test.variables === p.slug ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />} Validar
                  </button>
                ) : null}
              </div>
              <p className="mt-1 text-muted-foreground">
                Modelo: {p.model ?? p.defaultModel ?? "padrão"} · 24h: {p.stats ? `${p.stats.ok} ok, ${p.stats.fail} falha(s), ${ms(p.stats.avgLatency)}` : "sem uso"}
              </p>
              {results[p.slug] ? <p className={`mt-1 ${results[p.slug]!.ok ? "text-[oklch(0.8_0.16_150)]" : "text-destructive"}`}>{results[p.slug]!.text}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function MemberQueue({ userId }: Who) {
  const qc = useQueryClient();
  const fn = useServerFn(panelQueue);
  const saveFn = useServerFn(panelQueueSave);
  const q = useQuery({ queryKey: ["panel-queue", userId ?? "me"], queryFn: () => fn({ data: { userId } }) });
  const [items, setItems] = useState<{ slug: string; name: string; kind: string; enabled: boolean; model: string; defaultModel: string | null }[]>([]);
  useEffect(() => {
    if (q.data) setItems(q.data.rows.map((r) => ({ slug: r.slug, name: r.name, kind: r.kind, enabled: r.enabled, model: r.model ?? "", defaultModel: r.defaultModel })));
  }, [q.data]);
  const save = useMutation({
    mutationFn: () => saveFn({ data: { items: items.map((i) => ({ slug: i.slug, enabled: i.enabled, model: i.model || null })) } }),
    onSuccess: () => {
      toast.success("Fila salva: as próximas chamadas já seguem essa ordem");
      qc.invalidateQueries({ queryKey: ["panel-queue"] });
      qc.invalidateQueries({ queryKey: ["panel-overview"] });
    },
    onError: (e) => toast.error(errText(e)),
  });
  const move = (i: number, dir: -1 | 1) =>
    setItems((xs) => {
      const j = i + dir;
      if (j < 0 || j >= xs.length) return xs;
      const c = [...xs];
      [c[i], c[j]] = [c[j]!, c[i]!];
      return c;
    });
  if (q.isLoading) return <Loading />;
  if (q.error) return <Failed error={q.error} />;
  const self = q.data!.self;
  return (
    <Panel title="Fila de provedores" icon={ListOrdered}>
      <ReadOnlyNote show={!self} />
      <p className="mb-3 text-[12px] text-muted-foreground">
        A Nexus tenta na ordem de cima para baixo: se um falhar ou estiver sem cota, passa para o próximo. Deixe os gratuitos em cima para
        economizar e os pagos embaixo, ou o contrário quando precisar de qualidade. Desligado = nunca é usado.
      </p>
      {!items.length ? (
        <EmptyState icon={ListOrdered} title="Fila vazia" hint="Cadastre uma chave em Credenciais para montar a fila." />
      ) : (
        <ol className="space-y-1.5">
          {items.map((it, i) => (
            <li key={it.slug} className={`flex flex-wrap items-center gap-2 rounded-lg border border-white/[0.07] p-2 text-[12px] ${it.enabled ? "" : "opacity-55"}`}>
              <span className="w-5 text-center font-semibold tabular-nums text-muted-foreground">{i + 1}</span>
              <b className="min-w-[110px]">{it.name}</b>
              <span className="text-[10px] text-muted-foreground">{KIND[it.kind] ?? it.kind}</span>
              <input
                value={it.model}
                disabled={!self}
                onChange={(e) => setItems((xs) => xs.map((x, k) => (k === i ? { ...x, model: e.target.value } : x)))}
                placeholder={it.defaultModel ?? "modelo padrão"}
                className="min-w-[160px] flex-1 rounded-md border border-white/10 bg-black/30 px-2 py-1"
                aria-label={`Modelo de ${it.name}`}
              />
              {self ? (
                <span className="ml-auto inline-flex items-center gap-1">
                  <label className="mr-1 inline-flex items-center gap-1">
                    <input type="checkbox" checked={it.enabled} onChange={(e) => setItems((xs) => xs.map((x, k) => (k === i ? { ...x, enabled: e.target.checked } : x)))} /> ligado
                  </label>
                  <button onClick={() => move(i, -1)} disabled={i === 0} aria-label="Subir" className="rounded p-1 hover:bg-white/10 disabled:opacity-30"><ArrowUp className="size-3.5" /></button>
                  <button onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label="Descer" className="rounded p-1 hover:bg-white/10 disabled:opacity-30"><ArrowDown className="size-3.5" /></button>
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      )}
      {self && items.length ? (
        <button onClick={() => save.mutate()} disabled={save.isPending} className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground">
          {save.isPending ? <Loader2 className="size-4 animate-spin" /> : null} Salvar fila
        </button>
      ) : null}
    </Panel>
  );
}

// ------------------------------------------------------------------------------------------------
// API: chave pronta + passo a passo (VS Code, n8n, código)
// ------------------------------------------------------------------------------------------------
function CopyField({ label, value, secret = false }: { label: string; value: string; secret?: boolean }) {
  const [show, setShow] = useState(!secret);
  return (
    <div className="text-[12px]">
      <p className="mb-0.5 text-muted-foreground">{label}</p>
      <div className="flex items-center gap-1.5">
        <code className="min-w-0 flex-1 truncate rounded-md border border-white/10 bg-black/40 px-2 py-1.5">{show ? value : `${value.slice(0, 8)}••••••••${value.slice(-4)}`}</code>
        {secret ? <button onClick={() => setShow(!show)} className="text-muted-foreground">{show ? "esconder" : "mostrar"}</button> : null}
        <button
          onClick={() => navigator.clipboard?.writeText(value).then(() => toast.success("Copiado"), () => toast.error("Não consegui copiar"))}
          aria-label={`Copiar ${label}`}
          className="rounded p-1.5 hover:bg-white/10"
        >
          <Copy className="size-3.5" />
        </button>
      </div>
    </div>
  );
}

const GUIDES = (base: string, key: string) => [
  {
    id: "vscode-continue",
    title: "VS Code: Continue",
    steps: [
      "No VS Code, abra Extensões, procure \"Continue\" e instale.",
      "Abra o Continue (ícone na barra lateral) → engrenagem → \"Open config\" (config.yaml).",
      "Em models, adicione o bloco abaixo e salve. Pronto: chat e edição usam a sua fila.",
    ],
    code: `models:\n  - name: Nexus\n    provider: openai\n    model: nexus-auto\n    apiBase: ${base}\n    apiKey: ${key}\n    roles: [chat, edit, apply]`,
  },
  {
    id: "vscode-cline",
    title: "VS Code: Cline / Roo Code",
    steps: [
      "Instale a extensão Cline (ou Roo Code) no VS Code.",
      "Nas configurações dela, em API Provider escolha \"OpenAI Compatible\".",
      "Base URL: o endereço abaixo. API Key: a sua chave. Model ID: nexus-auto (ou um modelo da sua fila).",
    ],
    code: `Base URL: ${base}\nAPI Key:  ${key}\nModel ID: nexus-auto`,
  },
  {
    id: "n8n",
    title: "n8n",
    steps: [
      "No n8n, crie uma credencial \"OpenAI\".",
      "Em API Key cole a sua chave e em Base URL o endereço abaixo.",
      "Nos nós de IA (OpenAI Chat Model, AI Agent), use essa credencial e o modelo nexus-auto.",
    ],
    code: `API Key:  ${key}\nBase URL: ${base}\nModelo:   nexus-auto`,
  },
  {
    id: "claude",
    title: "Formato Claude (Anthropic)",
    steps: ["Ferramentas que falam o formato do Claude usam o endereço /messages com o cabeçalho x-api-key.", "Qualquer modelo \"claude-*\" vira automático (a sua fila)."],
    code: `curl ${base}/messages \\\n  -H "x-api-key: ${key}" \\\n  -H "anthropic-version: 2023-06-01" \\\n  -H "content-type: application/json" \\\n  -d '{"model":"claude-sonnet","max_tokens":512,"messages":[{"role":"user","content":"Olá!"}]}'`,
  },
  {
    id: "code",
    title: "Código (curl / JavaScript)",
    steps: ["Qualquer sistema que fale com a OpenAI funciona trocando o endereço e a chave."],
    code: `curl ${base}/chat/completions \\\n  -H "Authorization: Bearer ${key}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model":"nexus-auto","messages":[{"role":"user","content":"Olá!"}]}'\n\n// JavaScript (pacote openai)\nimport OpenAI from "openai";\nconst ai = new OpenAI({ baseURL: "${base}", apiKey: "${key}" });\nconst r = await ai.chat.completions.create({ model: "nexus-auto", messages: [{ role: "user", content: "Olá!" }] });`,
  },
];

export function MemberApi({ userId }: Who) {
  const fn = useServerFn(panelApiKey);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["panel-apikey", userId ?? "me"], queryFn: () => fn({ data: { userId } }), staleTime: Infinity });
  const rotate = useMutation({
    mutationFn: () => fn({ data: { rotate: true } }),
    onSuccess: (r) => {
      qc.setQueryData(["panel-apikey", "me"], r);
      toast.success("Chave nova criada. A antiga parou de funcionar.");
    },
    onError: (e) => toast.error(errText(e)),
  });
  const base = useMemo(() => (typeof window === "undefined" ? "https://intelligent-ai-router.lovable.app" : window.location.origin) + "/api/public/v1", []);
  const [tab, setTab] = useState("vscode-continue");
  const [confirm, setConfirm] = useState(false);
  if (q.isLoading) return <Loading />;
  if (q.error) return <Failed error={q.error} />;
  const key = q.data?.key ?? null;
  const shown = key ?? "SUA_CHAVE";
  const guides = GUIDES(base, shown);
  const g = guides.find((x) => x.id === tab) ?? guides[0]!;
  return (
    <div className="space-y-4">
      <Panel title="Sua API" icon={KeyRound}>
        {key ? (
          <div className="space-y-2">
            <CopyField label="Endereço (Base URL)" value={base} />
            <CopyField label="Sua chave" value={key} secret />
            <p className="text-[12px] text-muted-foreground">
              Esta chave é só sua: toda chamada com ela roda no SEU painel (sua fila, suas IAs, seus registros). Não compartilhe.
            </p>
            {confirm ? (
              <span className="inline-flex items-center gap-2 text-[12px]">
                Trocar a chave? A antiga para de funcionar na hora.
                <button onClick={() => { setConfirm(false); rotate.mutate(); }} className="font-semibold text-destructive">Sim, trocar</button>
                <button onClick={() => setConfirm(false)} className="text-muted-foreground">Não</button>
              </span>
            ) : (
              <button onClick={() => setConfirm(true)} disabled={rotate.isPending} className="inline-flex items-center gap-1 text-[12px] text-muted-foreground">
                <RefreshCw className="size-3.5" /> Trocar chave
              </button>
            )}
          </div>
        ) : (
          <p className="text-[12px] text-muted-foreground">
            Você está vendo o painel do membro: a chave dele termina em <b>{q.data?.last4 ?? "—"}</b> (só ele vê a chave inteira).
          </p>
        )}
      </Panel>
      <Panel title="Como conectar" icon={BookOpen}>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {guides.map((x) => (
            <button key={x.id} onClick={() => setTab(x.id)} className={`rounded-lg px-2.5 py-1 text-[12px] ${x.id === tab ? "bg-primary text-primary-foreground" : "bg-white/[0.06]"}`}>
              {x.title}
            </button>
          ))}
        </div>
        <ol className="mb-2 list-decimal space-y-1 pl-5 text-[12px]">
          {g.steps.map((s) => <li key={s}>{s}</li>)}
        </ol>
        <div className="relative">
          <pre className="max-h-72 overflow-auto rounded-lg border border-white/10 bg-black/50 p-3 text-[11px] leading-relaxed">{key ? g.code.replaceAll(key, `${key.slice(0, 8)}••••••••${key.slice(-4)}`) : g.code.replaceAll(shown, "SUA_CHAVE")}</pre>
          <button onClick={() => navigator.clipboard?.writeText(g.code).then(() => toast.success("Copiado (com a sua chave)"))} aria-label="Copiar exemplo" className="absolute right-2 top-2 rounded p-1.5 hover:bg-white/10">
            <Copy className="size-3.5" />
          </button>
        </div>
        <p className="mt-3 text-[12px] text-muted-foreground">
          Endereços que a sua chave abre: <code>/chat/completions</code> (formato OpenAI, com ferramentas e streaming), <code>/messages</code> (formato Claude) e{" "}
          <code>/models</code> (lista as IAs da sua fila). As outras APIs aparecem aqui quando o administrador liberar a função.
        </p>
      </Panel>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// Skills do membro
// ------------------------------------------------------------------------------------------------
type SkillRow = { id?: string; slug: string; name: string; description?: string; category?: string; triggers?: string[]; instructions: string; enabled: boolean; origin?: string };
const EMPTY: SkillRow = { slug: "", name: "", description: "", category: "geral", triggers: [], instructions: "", enabled: true };

export function MemberSkills({ userId }: Who) {
  const qc = useQueryClient();
  const fn = useServerFn(panelSkills);
  const saveFn = useServerFn(panelSkillSave);
  const toggleFn = useServerFn(panelSkillToggle);
  const adoptFn = useServerFn(panelSkillAdopt);
  const q = useQuery({ queryKey: ["panel-skills", userId ?? "me"], queryFn: () => fn({ data: { userId } }) });
  const [edit, setEdit] = useState<SkillRow | null>(null);
  const [filter, setFilter] = useState("");
  const refresh = () => qc.invalidateQueries({ queryKey: ["panel-skills"] });
  const save = useMutation({
    mutationFn: (s: SkillRow) => saveFn({ data: { ...s, triggers: (s.triggers ?? []).filter(Boolean) } as any }),
    onSuccess: () => {
      toast.success("Skill salva");
      setEdit(null);
      refresh();
    },
    onError: (e) => toast.error(errText(e)),
  });
  const toggle = useMutation({ mutationFn: (v: { id: string; enabled?: boolean; remove?: boolean }) => toggleFn({ data: v }), onSuccess: refresh, onError: (e) => toast.error(errText(e)) });
  const adopt = useMutation({ mutationFn: (id: string) => adoptFn({ data: { id } }), onSuccess: (r) => toast.success(`Skill trazida para a sua Nexus (${r.slug})`), onError: (e) => toast.error(errText(e)) });
  if (q.isLoading) return <Loading />;
  if (q.error) return <Failed error={q.error} />;
  const self = q.data!.self;
  const rows = (q.data!.rows as SkillRow[]).filter((r) => !filter || `${r.name} ${r.slug} ${r.description}`.toLowerCase().includes(filter.toLowerCase()));
  return (
    <Panel
      title={`Skills (${q.data!.rows.length})`}
      icon={Sparkles}
      action={self ? <button onClick={() => setEdit({ ...EMPTY })} className="inline-flex items-center gap-1 text-[12px] text-primary"><Plus className="size-3.5" /> Nova skill</button> : null}
    >
      <ReadOnlyNote show={!self} />
      <p className="mb-2 text-[12px] text-muted-foreground">
        {self
          ? "Começam com uma cópia das skills da Nexus. Ligue, desligue, edite ou crie as suas: a IA usa as ligadas quando o pedido combina."
          : "Skills do membro. \"Trazer para a minha Nexus\" copia uma delas para as suas skills."}
      </p>
      <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Procurar skill…" className="mb-2 w-full rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-sm" />
      {edit ? <SkillForm value={edit} busy={save.isPending} onCancel={() => setEdit(null)} onSave={(s) => save.mutate(s)} /> : null}
      {!rows.length ? (
        <EmptyState icon={Sparkles} title="Nenhuma skill" />
      ) : (
        <ul className="space-y-1.5">
          {rows.map((s) => (
            <li key={s.id ?? s.slug} className={`rounded-lg border border-white/[0.07] p-2 text-[12px] ${s.enabled ? "" : "opacity-55"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <b>{s.name}</b>
                <span className="text-muted-foreground">{s.slug}</span>
                {s.origin === "membro" ? <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary">criada por ele</span> : null}
                <span className="ml-auto inline-flex items-center gap-3">
                  {self && s.id ? (
                    <>
                      <label className="inline-flex items-center gap-1"><input type="checkbox" checked={s.enabled} onChange={(e) => toggle.mutate({ id: s.id!, enabled: e.target.checked })} /> ligada</label>
                      <button onClick={() => setEdit(s)} className="text-primary">Editar</button>
                      <button onClick={() => toggle.mutate({ id: s.id!, remove: true })} aria-label={`Apagar ${s.name}`} className="text-destructive"><Trash2 className="size-3.5" /></button>
                    </>
                  ) : !self && s.id ? (
                    <button onClick={() => adopt.mutate(s.id!)} disabled={adopt.isPending} className="text-primary">Trazer para a minha Nexus</button>
                  ) : null}
                </span>
              </div>
              {s.description ? <p className="mt-0.5 text-muted-foreground">{s.description}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function SkillForm({ value, busy, onSave, onCancel }: { value: SkillRow; busy: boolean; onSave: (s: SkillRow) => void; onCancel: () => void }) {
  const [s, setS] = useState(value);
  const slugify = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  return (
    <div className="mb-3 space-y-2 rounded-lg border border-primary/25 bg-primary/[0.04] p-3 text-[12px]">
      <div className="grid gap-2 sm:grid-cols-2">
        <label>Nome<input value={s.name} onChange={(e) => setS({ ...s, name: e.target.value, slug: s.id ? s.slug : slugify(e.target.value) })} className="mt-0.5 w-full rounded-md border border-white/10 bg-black/30 px-2 py-1.5" /></label>
        <label>Identificador<input value={s.slug} disabled={Boolean(s.id)} onChange={(e) => setS({ ...s, slug: slugify(e.target.value) })} className="mt-0.5 w-full rounded-md border border-white/10 bg-black/30 px-2 py-1.5" /></label>
      </div>
      <label className="block">Para que serve<input value={s.description ?? ""} onChange={(e) => setS({ ...s, description: e.target.value })} className="mt-0.5 w-full rounded-md border border-white/10 bg-black/30 px-2 py-1.5" /></label>
      <label className="block">Palavras que ativam (separe por vírgula)<input value={(s.triggers ?? []).join(", ")} onChange={(e) => setS({ ...s, triggers: e.target.value.split(",").map((x) => x.trim()) })} className="mt-0.5 w-full rounded-md border border-white/10 bg-black/30 px-2 py-1.5" /></label>
      <label className="block">Instruções<textarea value={s.instructions} onChange={(e) => setS({ ...s, instructions: e.target.value })} rows={8} className="mt-0.5 w-full rounded-md border border-white/10 bg-black/30 px-2 py-1.5 font-mono" /></label>
      <div className="flex gap-3">
        <button onClick={() => onSave(s)} disabled={busy || s.name.length < 2 || s.slug.length < 2 || s.instructions.trim().length < 10} className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground disabled:opacity-50">
          {busy ? "Salvando…" : "Salvar skill"}
        </button>
        <button onClick={onCancel} className="text-muted-foreground">Cancelar</button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// Admin: "Ver painel" de um membro (abas, só leitura)
// ------------------------------------------------------------------------------------------------
const VIEW_TABS = [
  { id: "dashboard", label: "Visão geral", icon: Gauge },
  { id: "monitoring", label: "Monitoramento", icon: Activity },
  { id: "logs", label: "Logs", icon: ScrollText },
  { id: "providers", label: "Provedores", icon: Server },
  { id: "queue", label: "Fila", icon: ListOrdered },
  { id: "api", label: "API", icon: PlugZap },
  { id: "skills", label: "Skills", icon: Sparkles },
] as const;

export function MemberPanelViewer({ userId, name, extra }: { userId: string; name: string; extra?: { id: string; label: string; render: () => React.ReactNode }[] }) {
  const [tab, setTab] = useState<string>("dashboard");
  const tabs = [...VIEW_TABS.map((t) => ({ id: t.id as string, label: t.label })), ...(extra ?? []).map((e) => ({ id: e.id, label: e.label }))];
  return (
    <div className="mt-3 rounded-xl border border-primary/25 bg-black/20 p-3">
      <p className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold"><MessagesSquare className="size-3.5 text-primary" /> Painel de {name} (só olhar)</p>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={`rounded-lg px-2.5 py-1 text-[12px] ${t.id === tab ? "bg-primary text-primary-foreground" : "bg-white/[0.06]"}`}>{t.label}</button>
        ))}
      </div>
      {tab === "dashboard" && <MemberDashboard userId={userId} />}
      {tab === "monitoring" && <MemberMonitoring userId={userId} />}
      {tab === "logs" && <MemberLogs userId={userId} />}
      {tab === "providers" && <MemberProviders userId={userId} />}
      {tab === "queue" && <MemberQueue userId={userId} />}
      {tab === "api" && <MemberApi userId={userId} />}
      {tab === "skills" && <MemberSkills userId={userId} />}
      {(extra ?? []).map((e) => (tab === e.id ? <div key={e.id}>{e.render()}</div> : null))}
    </div>
  );
}
