// Security Lab: audita os SEUS projetos (ZIP ou GitHub) e organiza pentests com Strix.
// O ZIP é aberto no navegador; ao servidor vão só a lista de dependências e os arquivos
// mais sensíveis para a revisão por IA gratuita.
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Bug,
  CheckCircle2,
  FileArchive,
  Github,
  History,
  Loader2,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  TriangleAlert,
} from "lucide-react";
import {
  secAiReview,
  secCheckDeps,
  secFetchGithub,
  secGetAudit,
  secListAudits,
  secQueueStrix,
  secSaveAudit,
} from "@/lib/nexus/security-lab.functions";
import {
  SEVERITY_LABEL,
  SEVERITY_ORDER,
  compareAudits,
  extractDependencies,
  isScannable,
  pickFilesForAi,
  scanFiles,
  type Finding,
  type ProjectFile,
  type Severity,
} from "@/lib/nexus/security-lab/scan";
import { EmptyState, Panel, StatTile } from "./ui-kit";

const SEV_CLS: Record<Severity, string> = {
  critica: "bg-destructive/15 text-destructive border-destructive/30",
  alta: "bg-[oklch(0.7_0.19_45/0.15)] text-[oklch(0.78_0.17_50)] border-[oklch(0.7_0.19_45/0.3)]",
  media:
    "bg-[var(--color-warning)]/10 text-[var(--color-warning)] border-[var(--color-warning)]/30",
  baixa: "bg-primary/10 text-primary border-primary/25",
  info: "bg-white/5 text-muted-foreground border-white/10",
};

type Step = { label: string; state: "esperando" | "rodando" | "ok" | "erro"; note?: string };

async function unzipToFiles(bytes: Uint8Array): Promise<{ files: ProjectFile[]; total: number }> {
  const { unzipSync } = await import("fflate");
  const entries = unzipSync(bytes, {
    filter: (f) => !f.name.endsWith("/") && isScannable(stripRoot(f.name), f.originalSize),
  });
  const dec = new TextDecoder("utf-8", { fatal: false });
  const files: ProjectFile[] = [];
  for (const [name, data] of Object.entries(entries)) {
    files.push({ path: stripRoot(name), content: dec.decode(data) });
  }
  return { files, total: Object.keys(entries).length };
}

// ZIP do GitHub vem com uma pasta "dono-repo-hash/" por cima: tira para os caminhos ficarem limpos.
function stripRoot(name: string) {
  return name.replace(/^[^/]+-[0-9a-f]{7,40}\//i, "");
}

export function SecurityLabPanel() {
  const qc = useQueryClient();
  const listFn = useServerFn(secListAudits);
  const list = useQuery({ queryKey: ["sec-audits"], queryFn: () => listFn() });
  const [openId, setOpenId] = useState<string | null>(null);
  const [tab, setTab] = useState<"auditar" | "pentest" | "historico">("auditar");
  const rows = (list.data?.rows ?? []) as any[];
  const audits = rows.filter((r) => r.kind === "leve");
  const last = audits[0];

  return (
    <div className="space-y-4">
      {list.data?.error === "tables" && (
        <div className="nx-card flex items-start gap-3 p-4 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-[var(--color-warning)]" />
          <p className="text-xs text-muted-foreground">
            Rode o SQL desta atualização para guardar as auditorias. A análise funciona, mas o
            relatório não fica salvo.
          </p>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={ShieldCheck} label="Auditorias" value={audits.length} />
        <StatTile
          icon={ShieldAlert}
          label="Críticas + altas (última)"
          value={last ? (last.summary?.critica ?? 0) + (last.summary?.alta ?? 0) : "—"}
          tone={last && (last.summary?.critica ?? 0) + (last.summary?.alta ?? 0) > 0 ? "bad" : "ok"}
        />
        <StatTile
          icon={Bug}
          label="Pentests"
          value={rows.filter((r) => r.kind === "strix").length}
        />
        <StatTile
          icon={Terminal}
          label="Na fila do Strix"
          value={
            rows.filter(
              (r) => r.kind === "strix" && ["na_fila", "rodando"].includes(r.strix_status),
            ).length
          }
        />
      </div>
      <div className="flex w-fit gap-1 rounded-xl border border-white/10 bg-black/20 p-1 text-xs">
        {(
          [
            ["auditar", "Auditar projeto"],
            ["pentest", "Pentest (Strix)"],
            ["historico", "Histórico"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`rounded-lg px-3 py-1.5 ${tab === id ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "auditar" && (
        <AuditForm
          previous={last ?? null}
          onDone={(id) => {
            qc.invalidateQueries({ queryKey: ["sec-audits"] });
            if (id) setOpenId(id);
          }}
        />
      )}
      {tab === "pentest" && (
        <StrixForm rows={rows.filter((r) => r.kind === "strix")} onOpen={setOpenId} />
      )}
      {tab === "historico" &&
        (rows.length === 0 ? (
          <EmptyState icon={History} title="Nenhuma auditoria ainda" />
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {rows.map((r) => (
              <li key={r.id}>
                <button
                  onClick={() => setOpenId(r.id)}
                  className="w-full rounded-xl border border-white/[0.07] bg-black/25 p-3 text-left hover:border-primary/30"
                >
                  <p className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-semibold">{r.target || "projeto"}</span>
                    <span className="shrink-0 text-muted-foreground">
                      {new Date(r.created_at).toLocaleString("pt-BR")}
                    </span>
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {r.kind === "strix"
                      ? `Pentest Strix · ${r.strix_status}`
                      : SEVERITY_ORDER.filter((s) => r.summary?.[s])
                          .map((s) => `${r.summary[s]} ${SEVERITY_LABEL[s].toLowerCase()}`)
                          .join(" · ") || "sem achados"}
                  </p>
                </button>
              </li>
            ))}
          </ul>
        ))}
      {openId && <AuditReport id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function AuditForm({
  previous,
  onDone,
}: {
  previous: any | null;
  onDone: (id: string | null) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [gh, setGh] = useState("");
  const [steps, setSteps] = useState<Step[]>([]);
  const [result, setResult] = useState<{ findings: Finding[]; target: string } | null>(null);
  const [running, setRunning] = useState(false);
  const deps = useServerFn(secCheckDeps);
  const ai = useServerFn(secAiReview);
  const fetchGh = useServerFn(secFetchGithub);
  const save = useServerFn(secSaveAudit);

  const update = (i: number, patch: Partial<Step>) =>
    setSteps((s) => s.map((x, k) => (k === i ? { ...x, ...patch } : x)));

  async function run(source: "zip" | "github") {
    setRunning(true);
    setResult(null);
    const plan: Step[] = [
      { label: "Abrir o projeto (no seu aparelho)", state: "esperando" },
      { label: "Procurar chaves e configurações perigosas", state: "esperando" },
      { label: "Checar dependências na base OSV (grátis)", state: "esperando" },
      { label: "Revisão dos arquivos sensíveis pela IA gratuita", state: "esperando" },
      { label: "Salvar relatório", state: "esperando" },
    ];
    setSteps(plan);
    try {
      update(0, { state: "rodando" });
      let bytes: Uint8Array;
      let target: string;
      if (source === "zip") {
        const f = fileRef.current?.files?.[0];
        if (!f) throw new Error("Escolha o ZIP do projeto.");
        bytes = new Uint8Array(await f.arrayBuffer());
        target = f.name;
      } else {
        const r = await fetchGh({ data: { url: gh.trim() } });
        const bin = atob(r.zipBase64);
        bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        target = r.name;
      }
      const { files } = await unzipToFiles(bytes);
      if (!files.length) throw new Error("Nenhum arquivo de código encontrado no ZIP.");
      update(0, { state: "ok", note: `${files.length} arquivos de código` });

      update(1, { state: "rodando" });
      const local = scanFiles(files);
      update(1, { state: "ok", note: `${local.length} achado(s)` });

      update(2, { state: "rodando" });
      const depList = extractDependencies(files);
      let depFindings: Finding[] = [];
      try {
        const r = await deps({ data: { deps: depList } });
        depFindings = r.findings;
        update(2, {
          state: "ok",
          note: `${depList.length} dependências · ${depFindings.length} vulnerabilidade(s)`,
        });
      } catch (e: any) {
        update(2, { state: "erro", note: e?.message ?? "falhou" });
      }

      update(3, { state: "rodando" });
      let aiFindings: Finding[] = [];
      let aiModel: string | null = null;
      try {
        const pick = pickFilesForAi(files);
        if (pick.length) {
          const r = await ai({ data: { files: pick } });
          aiFindings = r.findings;
          aiModel = r.model;
          update(3, {
            state: r.error ? "erro" : "ok",
            note:
              r.error ?? `${pick.length} arquivos · ${aiFindings.length} achado(s) · ${r.model}`,
          });
        } else update(3, { state: "ok", note: "nenhum arquivo sensível para revisar" });
      } catch (e: any) {
        update(3, { state: "erro", note: e?.message ?? "falhou" });
      }

      // ids únicos no relatório final
      const all = [...local, ...depFindings, ...aiFindings].map((f, i) => ({
        ...f,
        id: `f${i + 1}`,
      }));
      setResult({ findings: all, target });

      update(4, { state: "rodando" });
      try {
        const prevForSame = previous && previous.target === target ? previous.id : null;
        const r = await save({
          data: {
            target,
            source,
            findings: all,
            filesScanned: files.length,
            depsChecked: depList.length,
            aiModel,
            previousId: prevForSame,
          },
        });
        update(4, { state: "ok" });
        onDone(r.id);
      } catch (e: any) {
        update(4, { state: "erro", note: e?.message });
        onDone(null);
      }
    } catch (e: any) {
      setSteps((s) =>
        s.map((x) => (x.state === "rodando" ? { ...x, state: "erro", note: e?.message } : x)),
      );
      toast.error(e?.message ?? "Falhou");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Enviar projeto" icon={FileArchive}>
        <p className="mb-3 text-xs text-muted-foreground">
          Só projetos seus. O ZIP é aberto no seu aparelho; ao servidor vão só a lista de
          dependências e até 8 arquivos sensíveis (login, API, banco) para a IA gratuita revisar.
        </p>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".zip,application/zip"
              className="min-w-0 flex-1 text-xs"
            />
            <button
              onClick={() => run("zip")}
              disabled={running}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
            >
              {running ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Play className="size-3.5" />
              )}
              Auditar ZIP
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-3 py-2">
              <Github className="size-3.5 shrink-0 text-muted-foreground" />
              <input
                value={gh}
                onChange={(e) => setGh(e.target.value)}
                placeholder="https://github.com/dono/repositorio"
                className="w-full bg-transparent text-xs outline-none"
              />
            </label>
            <button
              onClick={() => run("github")}
              disabled={running || !gh.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs hover:bg-white/5 disabled:opacity-50"
            >
              <Play className="size-3.5 text-primary" />
              Auditar GitHub
            </button>
          </div>
          <p className="text-[10.5px] text-muted-foreground">
            Repositório privado: cadastre o secret <code>GITHUB_TOKEN</code> (leitura).
          </p>
        </div>
      </Panel>
      <Panel title="Andamento" icon={ShieldCheck}>
        {steps.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Rode uma auditoria para ver cada etapa aqui. Depois de corrigir, audite de novo o mesmo
            projeto: o relatório mostra o que foi resolvido.
          </p>
        ) : (
          <ol className="space-y-2">
            {steps.map((s) => (
              <li key={s.label} className="flex items-start gap-2 text-xs">
                {s.state === "rodando" ? (
                  <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
                ) : s.state === "ok" ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[oklch(0.8_0.16_150)]" />
                ) : s.state === "erro" ? (
                  <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
                ) : (
                  <span className="mt-1 size-3 shrink-0 rounded-full border border-white/20" />
                )}
                <div className="min-w-0">
                  <p>{s.label}</p>
                  {s.note && (
                    <p className="break-words text-[10.5px] text-muted-foreground">{s.note}</p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
        {result && !steps.some((s) => s.state === "rodando") && (
          <p className="mt-3 text-xs">
            <b>{result.findings.length}</b> achado(s) em <b>{result.target}</b>. O relatório
            completo abriu abaixo.
          </p>
        )}
      </Panel>
    </div>
  );
}

function FindingRow({ f, tag }: { f: Finding; tag?: string }) {
  return (
    <li className="rounded-xl border border-white/[0.07] bg-black/25 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${SEV_CLS[f.severity]}`}
        >
          {SEVERITY_LABEL[f.severity]}
        </span>
        <span className="text-[10px] text-muted-foreground">
          {f.source === "ia"
            ? "IA · não confirmado"
            : f.source === "osv"
              ? "OSV · confirmado"
              : "scanner · confirmado"}
        </span>
        {tag && (
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] text-primary">
            {tag}
          </span>
        )}
      </div>
      <p className="mt-1.5 text-xs font-semibold">{f.title}</p>
      <p className="mt-0.5 break-all font-mono text-[10.5px] text-muted-foreground">
        {f.file}
        {f.line ? `:${f.line}` : ""}
      </p>
      {f.evidence && (
        <pre className="mt-1.5 overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-black/40 p-2 text-[10.5px]">
          {f.evidence}
        </pre>
      )}
      <p className="mt-1.5 text-[11px] text-muted-foreground">
        <b className="text-foreground">Como corrigir:</b> {f.fix}
      </p>
    </li>
  );
}

function AuditReport({ id, onClose }: { id: string; onClose: () => void }) {
  const fn = useServerFn(secGetAudit);
  const q = useQuery({ queryKey: ["sec-audit", id], queryFn: () => fn({ data: { id } }) });
  const [filter, setFilter] = useState<Severity | "todas">("todas");
  const a = q.data?.audit as any;
  if (q.isLoading) return <Loader2 className="size-4 animate-spin text-muted-foreground" />;
  if (!a) return null;
  if (a.kind === "strix")
    return (
      <Panel
        title={`Pentest Strix · ${a.target}`}
        icon={Bug}
        action={
          <button onClick={onClose} className="text-xs text-muted-foreground">
            Fechar
          </button>
        }
      >
        <p className="text-xs">
          Situação: <b>{a.strix_status}</b>
          {a.summary?.vulnerable
            ? " · encontrou vulnerabilidades"
            : a.strix_status === "concluido"
              ? " · sem achados"
              : ""}
        </p>
        {a.strix_report ? (
          <pre className="mt-3 max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/40 p-3 text-[11px]">
            {a.strix_report}
          </pre>
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">
            {a.strix_status === "na_fila"
              ? "Esperando o runner pegar o trabalho (ele precisa estar ligado na sua máquina com Docker)."
              : a.strix_status === "rodando"
                ? "O Strix está rodando na sua máquina."
                : (a.strix_log ?? "Sem relatório.")}
          </p>
        )}
      </Panel>
    );
  const findings = (a.findings ?? []) as Finding[];
  const diff = q.data?.previous ? compareAudits(q.data.previous.findings ?? [], findings) : null;
  const shown = findings
    .filter((f) => filter === "todas" || f.severity === filter)
    .sort((x, y) => SEVERITY_ORDER.indexOf(x.severity) - SEVERITY_ORDER.indexOf(y.severity));
  const isNew = new Set(diff?.added.map((f) => `${f.category}|${f.title}|${f.file}`));
  return (
    <Panel
      title={`Relatório · ${a.target}`}
      icon={ShieldAlert}
      action={
        <button onClick={onClose} className="text-xs text-muted-foreground">
          Fechar
        </button>
      }
    >
      <p className="text-[11px] text-muted-foreground">
        {new Date(a.created_at).toLocaleString("pt-BR")} · {a.summary?.files ?? "?"} arquivos ·{" "}
        {a.summary?.deps ?? 0} dependências{a.summary?.aiModel ? ` · IA: ${a.summary.aiModel}` : ""}
      </p>
      {diff && (
        <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-lg border border-[oklch(0.74_0.17_150/0.3)] p-2">
            <p className="text-lg font-semibold text-[oklch(0.8_0.16_150)]">{diff.fixed.length}</p>
            corrigidos
          </div>
          <div className="rounded-lg border border-white/10 p-2">
            <p className="text-lg font-semibold">{diff.remaining.length}</p>
            continuam
          </div>
          <div className="rounded-lg border border-destructive/30 p-2">
            <p className="text-lg font-semibold text-destructive">{diff.added.length}</p>
            novos
          </div>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-1 text-[11px]">
        {(["todas", ...SEVERITY_ORDER] as const).map((s) => {
          const n =
            s === "todas" ? findings.length : findings.filter((f) => f.severity === s).length;
          if (s !== "todas" && !n) return null;
          return (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`rounded-lg border px-2 py-1 ${filter === s ? "border-primary/40 bg-primary/10 text-primary" : "border-white/10 text-muted-foreground"}`}
            >
              {s === "todas" ? "Todas" : SEVERITY_LABEL[s]} ({n})
            </button>
          );
        })}
      </div>
      {shown.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="Nenhum achado"
          hint="O scanner, a base OSV e a IA não encontraram problemas."
        />
      ) : (
        <ul className="mt-3 grid gap-2 lg:grid-cols-2">
          {shown.map((f) => (
            <FindingRow
              key={f.id}
              f={f}
              tag={isNew.has(`${f.category}|${f.title}|${f.file}`) ? "novo" : undefined}
            />
          ))}
        </ul>
      )}
      {diff && diff.fixed.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs text-[oklch(0.8_0.16_150)]">
            Ver os {diff.fixed.length} corrigidos desde a auditoria anterior
          </summary>
          <ul className="mt-2 grid gap-2 lg:grid-cols-2">
            {diff.fixed.map((f) => (
              <FindingRow key={`fx-${f.id}`} f={f} tag="corrigido" />
            ))}
          </ul>
        </details>
      )}
      <p className="mt-3 text-[10.5px] text-muted-foreground">
        Achados da IA são pistas: confirme no código antes de mudar. Scanner e OSV são confirmados
        pelo próprio arquivo ou pela base de vulnerabilidades.
      </p>
    </Panel>
  );
}

function StrixForm({ rows, onOpen }: { rows: any[]; onOpen: (id: string) => void }) {
  const qc = useQueryClient();
  const queue = useServerFn(secQueueStrix);
  const [target, setTarget] = useState("");
  const [mode, setMode] = useState<"quick" | "standard" | "deep">("quick");
  const [ok, setOk] = useState(false);
  const m = useMutation({
    mutationFn: () => queue({ data: { target: target.trim(), mode, authorized: true } }),
    onSuccess: (r) => {
      toast.success("Pentest na fila.");
      if (!r.runnerToken)
        toast.message(
          "Falta o secret NEXUS_RUNNER_TOKEN para o runner conseguir pegar o trabalho.",
        );
      setTarget("");
      setOk(false);
      qc.invalidateQueries({ queryKey: ["sec-audits"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Novo pentest" icon={Bug}>
        <p className="mb-3 text-xs text-muted-foreground">
          O Strix precisa de Docker, então roda no <b>runner</b> numa máquina sua (PC ou VPS). A
          Nexus só organiza a fila e mostra o relatório. Instruções:{" "}
          <code>tools/strix-runner/LEIA-ME.md</code>.
        </p>
        <div className="space-y-2">
          <input
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="https://github.com/voce/projeto ou https://seu-app.com"
            className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none focus:border-primary/50"
          />
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as any)}
            className="w-full rounded-lg border border-white/10 bg-black/30 px-2 py-2 text-xs"
          >
            <option value="quick">Rápido</option>
            <option value="standard">Padrão</option>
            <option value="deep">Profundo (demora mais)</option>
          </select>
          <label className="flex items-start gap-2 text-[11px]">
            <input
              type="checkbox"
              checked={ok}
              onChange={(e) => setOk(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              Este alvo é <b>meu</b> e eu autorizo o teste. Não vou testar sites ou sistemas de
              terceiros.
            </span>
          </label>
          <button
            onClick={() => m.mutate()}
            disabled={!ok || !target.trim() || m.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-40"
          >
            {m.isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Play className="size-3.5" />
            )}
            Colocar na fila
          </button>
        </div>
      </Panel>
      <Panel title="Fila do Strix" icon={RotateCcw}>
        {rows.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum pentest ainda.</p>
        ) : (
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={r.id}>
                <button
                  onClick={() => onOpen(r.id)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-black/25 px-3 py-2 text-left text-xs hover:border-primary/30"
                >
                  <span className="min-w-0 truncate">{r.target}</span>
                  <span className="shrink-0 text-muted-foreground">{r.strix_status}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
