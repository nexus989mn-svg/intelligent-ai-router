// Security Lab: audita os SEUS projetos (ZIP ou GitHub) e organiza pentests com Strix.
// O ZIP é aberto no navegador; ao servidor vão só a lista de dependências e os arquivos
// mais sensíveis para a revisão por IA gratuita.
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Bug,
  CheckCircle2,
  Download,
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
  secDeepPrepare,
  secDeepStart,
  secDeepStatus,
  secFetchGithub,
  secGetAudit,
  secListAudits,
  secQueueStrix,
  secLinkStart,
  secSaveAudit,
} from "@/lib/nexus/security-lab.functions";
import {
  SEVERITY_LABEL,
  SEVERITY_ORDER,
  compareAudits,
  extractDependencies,
  pickFilesForAi,
  scanFiles,
  type Finding,
  type ProjectFile,
  type Severity,
} from "@/lib/nexus/security-lab/scan";
import { defenseChecklist, routeFindings, routeInventory } from "@/lib/nexus/security-lab/surface";
import { groupFindings, securityScore, type FindingGroup } from "@/lib/nexus/security-lab/group";
import { EmptyState, Panel, StatTile } from "./ui-kit";
import { base64ToBytes, unzipToFiles } from "@/lib/nexus/project-zip";

const SEV_CLS: Record<Severity, string> = {
  critica: "bg-destructive/15 text-destructive border-destructive/30",
  alta: "bg-[oklch(0.7_0.19_45/0.15)] text-[oklch(0.78_0.17_50)] border-[oklch(0.7_0.19_45/0.3)]",
  media:
    "bg-[var(--color-warning)]/10 text-[var(--color-warning)] border-[var(--color-warning)]/30",
  baixa: "bg-primary/10 text-primary border-primary/25",
  info: "bg-white/5 text-muted-foreground border-white/10",
};

type Step = { label: string; state: "esperando" | "rodando" | "ok" | "erro"; note?: string };

export function SecurityLabPanel() {
  const qc = useQueryClient();
  const listFn = useServerFn(secListAudits);
  const list = useQuery({ queryKey: ["sec-audits"], queryFn: () => listFn() });
  const [openId, setOpenId] = useState<string | null>(null);
  const [tab, setTab] = useState<"auditar" | "link" | "pentest" | "historico">("auditar");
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
            ["link", "Atacar pelo link"],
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
      {tab === "link" && (
        <LinkAttackForm
          rows={rows.filter((r) => r.source === "link")}
          onOpen={(id) => {
            qc.invalidateQueries({ queryKey: ["sec-audits"] });
            setOpenId(id);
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
  const [client, setClient] = useState("");
  const [deep, setDeep] = useState(true);
  const [siteUrl, setSiteUrl] = useState("");
  const [aiAttack, setAiAttack] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const prepareDeep = useServerFn(secDeepPrepare);
  const startDeep = useServerFn(secDeepStart);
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
      { label: "Checar dependências na base OSV", state: "esperando" },
      { label: "Mapear rotas e barreiras de defesa", state: "esperando" },
      { label: "Revisão pela IA atacante + conferência por segunda IA", state: "esperando" },
      { label: "Salvar relatório", state: "esperando" },
      ...(deep ? [{ label: "Varredura profunda na máquina do GitHub", state: "esperando" as const }] : []),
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
        bytes = base64ToBytes(r.zipBase64);
        target = r.name;
      }
      const { files } = await unzipToFiles(bytes);
      if (!files.length) throw new Error("Nenhum arquivo de código encontrado no ZIP.");
      const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
      const sha256 = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
      update(0, { state: "ok", note: `${files.length} arquivos de código · SHA-256 ${sha256.slice(0, 12)}…` });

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
      const routes = routeInventory(files);
      const routeIssues = routeFindings(routes);
      const defenses = defenseChecklist(files, routes);
      update(3, {
        state: "ok",
        note: `${routes.length} rota(s) · ${routeIssues.length} ponto(s) de entrada fracos · ${defenses.filter((d) => d.ok === false).length} barreira(s) faltando`,
      });

      update(4, { state: "rodando" });
      let aiFindings: Finding[] = [];
      let aiModel: string | null = null;
      try {
        const pick = pickFilesForAi(files);
        if (pick.length) {
          const r = await ai({ data: { files: pick } });
          aiFindings = r.findings;
          aiModel = r.model;
          update(4, {
            state: r.error ? "erro" : "ok",
            note:
              r.error ?? `${pick.length} arquivos · ${aiFindings.length} achado(s) · ${r.model}`,
          });
        } else update(4, { state: "ok", note: "nenhum arquivo sensível para revisar" });
      } catch (e: any) {
        update(4, { state: "erro", note: e?.message ?? "falhou" });
      }

      // ids únicos no relatório final
      const all = [...local, ...routeIssues, ...depFindings, ...aiFindings].map((f, i) => ({
        ...f,
        id: `f${i + 1}`,
      }));
      setResult({ findings: all, target });

      update(5, { state: "rodando" });
      let auditId: string | null = null;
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
            sha256,
            client: client.trim(),
            surface: routes.slice(0, 600).map((r) => ({
              methods: r.methods,
              path: r.path,
              file: r.file,
              line: r.line,
              auth: r.auth,
              validation: r.validation,
              rateLimit: r.rateLimit,
              kind: r.kind,
            })),
            defenses,
          },
        });
        auditId = r.id;
        update(5, { state: "ok" });
      } catch (e: any) {
        update(5, { state: "erro", note: e?.message });
      }

      if (deep && auditId) {
        update(6, { state: "rodando", note: "enviando o projeto" });
        try {
          const site = siteUrl.trim() || null;
          const prep = await prepareDeep({ data: { auditId } });
          const form = new FormData();
          form.append("cacheControl", "60");
          form.append("", new Blob([bytes as BlobPart], { type: "application/zip" }));
          const up = await fetch(prep.uploadUrl, { method: "PUT", body: form, headers: { "x-upsert": "true" } });
          if (!up.ok) throw new Error(`envio do ZIP falhou (${up.status})`);
          await startDeep({ data: { auditId, zipPath: prep.path, url: site, aiAttack: aiAttack && !!site, authorized } });
          update(6, { state: "ok", note: "rodando no GitHub — o relatório se atualiza sozinho quando terminar" });
        } catch (e: any) {
          update(6, { state: "erro", note: e?.message });
        }
      }
      onDone(auditId);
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
          dependências e até 8 arquivos sensíveis (login, API, banco) para a IA revisar.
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
              disabled={running || (deep && !!siteUrl.trim() && !authorized)}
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
              disabled={running || !gh.trim() || (deep && !!siteUrl.trim() && !authorized)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs hover:bg-white/5 disabled:opacity-50"
            >
              <Play className="size-3.5 text-primary" />
              Auditar GitHub
            </button>
          </div>
          <p className="text-[10.5px] text-muted-foreground">
            Repositório privado: cadastre o secret <code>GITHUB_TOKEN</code> (leitura).
          </p>
          <input
            value={client}
            onChange={(e) => setClient(e.target.value)}
            placeholder="Cliente (sai no PDF do contrato)"
            className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none"
          />
          <label className="flex items-start gap-2 text-xs">
            <input type="checkbox" checked={deep} onChange={(e) => setDeep(e.target.checked)} className="mt-0.5" />
            <span>
              <b>Varredura profunda</b> na máquina do GitHub: gitleaks, semgrep, osv-scanner, trivy e
              banco de teste com as migrações (confere o RLS de verdade). O ZIP é apagado no fim.
            </span>
          </label>
          {deep && (
            <div className="space-y-2 rounded-lg border border-white/10 p-2.5">
              <input
                value={siteUrl}
                onChange={(e) => setSiteUrl(e.target.value)}
                placeholder="Endereço publicado (opcional): https://meusite.com"
                className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none"
              />
              {siteUrl.trim() && (
                <>
                  <label className="flex items-start gap-2 text-[11px]">
                    <input type="checkbox" checked={aiAttack} onChange={(e) => setAiAttack(e.target.checked)} className="mt-0.5" />
                    <span>Ataque com IA (Strix): tenta explorar o site de verdade. Demora até 40 min.</span>
                  </label>
                  <label className="flex items-start gap-2 text-[11px]">
                    <input type="checkbox" checked={authorized} onChange={(e) => setAuthorized(e.target.checked)} className="mt-0.5" />
                    <span>O site é meu ou tenho autorização por escrito do dono para testá-lo.</span>
                  </label>
                </>
              )}
            </div>
          )}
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

function sourceLabel(f: { source: string; confirmed: boolean; verified?: boolean; tool?: string }) {
  const who = f.source === "ia" ? "IA" : f.source === "osv" ? "OSV" : f.source === "deep" ? (f.tool ?? "varredura") : "scanner";
  return `${who} · ${f.confirmed || f.verified ? "confirmado" : "a confirmar"}`;
}

function GroupCard({ g, tag }: { g: FindingGroup; tag?: string }) {
  const [open, setOpen] = useState(g.items.length <= 3);
  return (
    <li className="rounded-xl border border-white/[0.07] bg-black/25 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${SEV_CLS[g.severity]}`}>
          {SEVERITY_LABEL[g.severity]}
        </span>
        <span className="text-[10px] text-muted-foreground">{sourceLabel(g)}</span>
        {tag && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] text-primary">{tag}</span>}
      </div>
      <p className="mt-1.5 text-xs font-semibold">{g.title}</p>
      <p className="mt-1 text-[11px] text-muted-foreground">
        <b className="text-foreground">Como corrigir:</b> {g.fix}
      </p>
      <button onClick={() => setOpen(!open)} className="mt-1.5 text-[10.5px] text-primary">
        {open ? "Esconder" : "Ver"} {g.items.length} local(is)
      </button>
      {open && (
        <ul className="mt-1 space-y-1">
          {g.items.slice(0, 200).map((f) => (
            <li key={f.id} className="rounded-md bg-black/40 p-1.5">
              <p className="break-all font-mono text-[10.5px] text-muted-foreground">
                {f.file}
                {f.line ? `:${f.line}` : ""}
              </p>
              {f.evidence && <p className="mt-0.5 break-all text-[10.5px]">{f.evidence.slice(0, 220)}</p>}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function DeepStatus({ audit, onDone }: { audit: any; onDone: () => void }) {
  const d = audit.summary?.deep;
  const fn = useServerFn(secDeepStatus);
  const running = d?.status === "rodando" && d?.job_id;
  const q = useQuery({
    queryKey: ["sec-deep", d?.job_id],
    queryFn: () => fn({ data: { jobId: d.job_id } }),
    enabled: !!running,
    refetchInterval: running ? 10_000 : false,
  });
  useEffect(() => {
    if (q.data && ["succeeded", "failed"].includes(q.data.status)) onDone();
  }, [q.data?.status]);
  if (!d) return null;
  if (running) {
    const log = q.data?.log ?? [];
    const mins = q.data?.startedAt ? Math.max(0, Math.round((Date.now() - new Date(q.data.startedAt).getTime()) / 60000)) : null;
    return (
      <div className="mt-2 rounded-lg border border-primary/20 bg-primary/[0.04] p-2 text-[11px]">
        <p className="flex items-center gap-2 text-primary">
          <Loader2 className="size-3.5 animate-spin" />
          Varredura profunda no GitHub: {q.data?.stage ?? "na fila"}
          {mins !== null ? ` · ${mins} min` : ""}
          {q.data?.status === "failed" ? ` · falhou: ${q.data.error}` : ""}
        </p>
        {/* V55: o que a máquina está fazendo agora (atualiza sozinho) */}
        {log.length ? (
          <ol className="mt-1.5 grid max-h-48 gap-0.5 overflow-y-auto font-mono text-[10.5px] text-muted-foreground">
            {log.map((l, i) => (
              <li key={i} className={i === log.length - 1 ? "text-foreground" : ""}>
                {new Date(l.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · {l.text}
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-1 text-muted-foreground">Esperando a máquina do GitHub mandar o primeiro sinal…</p>
        )}
      </div>
    );
  }
  return (
    <div className="mt-2 rounded-lg border border-white/10 p-2 text-[11px]">
      <p className="font-semibold">Varredura profunda</p>
      <ul className="mt-1 grid gap-0.5 text-muted-foreground sm:grid-cols-2">
        {Object.entries(d.tools ?? {}).map(([k, v]) => (
          <li key={k}>
            <b className="text-foreground">{k}:</b> {String(v)}
          </li>
        ))}
      </ul>
      {d.rls?.errors?.length ? (
        <p className="mt-1 text-[10.5px] text-muted-foreground">
          {d.rls.failed} migração(ões) não rodaram no banco de teste; RLS dessas tabelas vem só da leitura do código.
        </p>
      ) : null}
      {d.strix?.summary && (
        <details className="mt-1">
          <summary className="cursor-pointer text-primary">Ataque com IA (Strix)</summary>
          <pre className="mt-1 max-h-[40vh] overflow-auto whitespace-pre-wrap break-words rounded bg-black/40 p-2 text-[10.5px]">
            {d.strix.summary}
          </pre>
        </details>
      )}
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
          {sourceLabel(f)}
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
  const groups = groupFindings(findings);
  const shownGroups = groups.filter((g) => filter === "todas" || g.severity === filter);
  const isNew = new Set(diff?.added.map((f) => `${f.category}|${f.title}|${f.file}`));
  const surface = (a.summary?.surface ?? []) as any[];
  const defenses = (a.summary?.defenses ?? []) as any[];
  const score = securityScore(findings);
  // V54: enquanto o ataque roda (ou se não terminou) não existe nota — mostrar 100/100 era alarme falso de "seguro"
  const deepState = a.summary?.deep?.status as string | undefined;
  const pending = deepState === "rodando";
  const broken = a.status === "falhou" || deepState === "falhou";
  const viaLink = Boolean(a.summary?.link);
  async function downloadPdf() {
    const { buildAuditPdf } = await import("@/lib/nexus/security-lab/pdf");
    const bytes = buildAuditPdf({
      target: a.target,
      client: a.summary?.client,
      createdAt: a.created_at,
      sha256: a.summary?.sha256,
      files: a.summary?.files,
      deps: a.summary?.deps,
      aiModel: a.summary?.aiModel,
      findings,
      surface,
      defenses,
      deep: a.summary?.deep,
    });
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `auditoria-${String(a.target).replace(/[^A-Za-z0-9._-]+/g, "-").replace(/\.zip$/i, "")}-${String(a.created_at).slice(0, 10)}.pdf`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  return (
    <Panel
      title={`Relatório · ${a.target}`}
      icon={ShieldAlert}
      action={
        <div className="flex items-center gap-3">
          <button
            onClick={downloadPdf}
            disabled={pending}
            title={pending ? "O PDF sai quando o ataque terminar" : undefined}
            className="inline-flex items-center gap-1 rounded-lg border border-primary/30 px-2 py-1 text-xs text-primary disabled:opacity-40"
          >
            <Download className="size-3.5" /> Baixar PDF
          </button>
          <button onClick={onClose} className="text-xs text-muted-foreground">
            Fechar
          </button>
        </div>
      }
    >
      <p className="text-sm font-semibold">
        {pending
          ? `Ataque em andamento${findings.length ? ` · ${findings.length} ocorrência(s) até agora` : ""} — a nota sai quando terminar`
          : broken
            ? "O ataque não terminou — sem nota (não quer dizer que o site está seguro)"
            : `Nota ${score}/100 · ${findings.length} ocorrência(s) em ${groups.length} problema(s)`}
      </p>
      <p className="text-[11px] text-muted-foreground">
        {a.summary?.client ? `${a.summary.client} · ` : ""}
        {new Date(a.created_at).toLocaleString("pt-BR")} ·{" "}
        {viaLink ? "ataque pelo link (sem código)" : `${a.summary?.files ?? "?"} arquivos · ${a.summary?.deps ?? 0} dependências`}
        {a.summary?.aiModel ? ` · IA: ${a.summary.aiModel}` : ""}
        {a.summary?.sha256 ? ` · SHA-256 ${a.summary.sha256.slice(0, 16)}…` : ""}
      </p>
      <DeepStatus audit={a} onDone={() => q.refetch()} />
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
          const n = s === "todas" ? groups.length : groups.filter((g) => g.severity === s).length;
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
      {shownGroups.length === 0 ? (
        pending ? (
          <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> Ainda atacando. Os achados aparecem aqui quando a IA terminar (até 40 min).
          </p>
        ) : broken ? (
          <p className="mt-4 text-xs text-destructive">O ataque parou antes do fim. Rode de novo para ter o resultado.</p>
        ) : (
          <EmptyState
            icon={ShieldCheck}
            title="Nenhum achado"
            hint={viaLink ? "O teste de exposição e o ataque da IA não acharam problema no site." : "O scanner, a base OSV e a IA não encontraram problemas."}
          />
        )
      ) : (
        <ul className="mt-3 grid gap-2 lg:grid-cols-2">
          {shownGroups.map((g) => (
            <GroupCard
              key={g.key}
              g={g}
              tag={g.items.some((f) => isNew.has(`${f.category}|${f.title}|${f.file}`)) ? "novo" : undefined}
            />
          ))}
        </ul>
      )}
      {defenses.length > 0 && (
        <details className="mt-3" open>
          <summary className="cursor-pointer text-xs font-semibold">
            Barreiras de defesa ({defenses.filter((d) => d.ok === false).length} faltando)
          </summary>
          <ul className="mt-2 grid gap-1.5 lg:grid-cols-2">
            {defenses.map((d) => (
              <li key={d.id} className="rounded-lg border border-white/[0.07] p-2 text-[11px]">
                <span className={d.ok === false ? "text-destructive" : d.ok ? "text-[oklch(0.8_0.16_150)]" : "text-muted-foreground"}>
                  {d.ok === false ? "Falta" : d.ok ? "OK" : "Não se aplica"}
                </span>{" "}
                · <b>{d.label}</b>
                {d.ok !== true && <p className="mt-0.5 text-muted-foreground">{d.how}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {surface.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-semibold">
            Superfície de ataque: {surface.length} rota(s), {surface.filter((r) => !r.auth).length} sem login
          </summary>
          <ul className="mt-2 space-y-0.5 font-mono text-[10.5px]">
            {surface.map((r, i) => (
              <li key={i} className={r.auth ? "text-muted-foreground" : "text-[oklch(0.78_0.17_50)]"}>
                {r.methods.join(",")} {r.path} [{r.auth ? "login" : "aberta"}
                {r.validation ? " · valida" : ""}
                {r.rateLimit ? " · limite" : ""}] {r.kind}
              </li>
            ))}
          </ul>
        </details>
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
        "Confirmado" = comprovado pelo arquivo, pela base de vulnerabilidades, pelo banco de teste ou
        pelo teste no site. "A confirmar" = indício (rotas vistas só no código ou IA sem segunda
        conferência): verifique antes de mudar. Achados da IA que a segunda IA derrubou já saíram.
      </p>
    </Panel>
  );
}

/** V48: só o link — a máquina do GitHub testa o site publicado e a IA (Strix) tenta invadir de verdade. */
function LinkAttackForm({ rows, onOpen }: { rows: any[]; onOpen: (id: string) => void }) {
  const start = useServerFn(secLinkStart);
  const [url, setUrl] = useState("");
  const [client, setClient] = useState("");
  const [ai, setAi] = useState(true);
  const [ok, setOk] = useState(false);
  const m = useMutation({
    mutationFn: () => start({ data: { url: url.trim(), aiAttack: ai, authorized: true, client: client.trim() } }),
    onSuccess: (r) => {
      toast.success(ai ? "Ataque iniciado. A IA pode levar até 40 min; o relatório abre sozinho quando terminar." : "Teste iniciado.");
      setUrl("");
      setOk(false);
      onOpen(r.auditId);
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Atacar pelo link" icon={Bug}>
        <p className="mb-3 text-xs text-muted-foreground">
          Sem enviar código: cole o endereço publicado. A máquina do GitHub procura arquivos e rotas expostos e, com a IA
          ligada, o Strix tenta explorar o site de verdade (injeção, acesso sem login, vazamento de dados…). Não grava nada no site.
        </p>
        <div className="space-y-2">
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://seu-site.com" inputMode="url" className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none focus:border-primary/50" />
          <input value={client} onChange={(e) => setClient(e.target.value)} placeholder="Cliente (opcional, sai no PDF)" className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none" />
          <label className="flex items-start gap-2 text-[11px]">
            <input type="checkbox" checked={ai} onChange={(e) => setAi(e.target.checked)} className="mt-0.5" />
            <span><b>IA atacando</b> (Strix, usa as IAs da Nexus). Demora até 40 min. Desligado: só o teste rápido de exposição.</span>
          </label>
          <label className="flex items-start gap-2 text-[11px]">
            <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} className="mt-0.5" />
            <span>O site é <b>meu</b> ou tenho autorização por escrito do dono para atacá-lo.</span>
          </label>
          <button onClick={() => m.mutate()} disabled={!ok || !/^https?:\/\/\S+\.\S+/.test(url.trim()) || m.isPending} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-40">
            {m.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />} Atacar
          </button>
        </div>
      </Panel>
      <Panel title="Ataques pelo link" icon={History}>
        {rows.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhum ainda.</p>
        ) : (
          <ul className="space-y-1.5">
            {rows.map((r) => (
              <li key={r.id}>
                <button onClick={() => onOpen(r.id)} className="w-full rounded-lg border border-white/10 px-3 py-2 text-left text-xs hover:border-primary/40">
                  <span className="font-medium">{r.target}</span>
                  <span className="ml-2 text-muted-foreground">{r.status === "rodando" ? "rodando…" : new Date(r.finished_at ?? r.created_at).toLocaleString("pt-BR")}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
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
