// Motor de desenvolvimento: carrega um projeto (ZIP ou GitHub) e oferece arquitetura,
// revisão, correção de bug, testes, documentação, dependências e pull request.
// Usa só a fila GRATUITA. Nenhum código do projeto é executado.
import { useMemo, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  BookText,
  Bug,
  Code2,
  Download,
  FileArchive,
  FlaskConical,
  GitPullRequest,
  Github,
  Layers,
  Loader2,
  Package,
  ScanSearch,
  Sparkles,
} from "lucide-react";
import {
  devDocs,
  devExplain,
  devFix,
  devOpenPr,
  devOutdated,
  devReview,
  devTests,
} from "@/lib/nexus/dev-engine.functions";
import { secCheckDeps, secFetchGithub } from "@/lib/nexus/security-lab.functions";
import {
  findRelevantFiles,
  lineDiff,
  mapProject,
  mapToText,
  testPathFor,
  type ProjectMap,
} from "@/lib/nexus/dev-engine/analyze";
import { extractDependencies, type ProjectFile } from "@/lib/nexus/security-lab/scan";
import { base64ToBytes, downloadText, downloadZip, unzipToFiles } from "@/lib/nexus/project-zip";
import { Markdown } from "./Markdown";
import { EmptyState, Panel, StatTile } from "./ui-kit";

type Tool = "arquitetura" | "revisao" | "bug" | "testes" | "docs" | "deps";
const TOOLS: { id: Tool; label: string; icon: any }[] = [
  { id: "arquitetura", label: "Arquitetura", icon: Layers },
  { id: "revisao", label: "Revisão", icon: ScanSearch },
  { id: "bug", label: "Corrigir bug", icon: Bug },
  { id: "testes", label: "Testes", icon: FlaskConical },
  { id: "docs", label: "Documentação", icon: BookText },
  { id: "deps", label: "Dependências", icon: Package },
];

type Project = {
  name: string;
  source: "zip" | "github";
  repo: string | null;
  files: ProjectFile[];
  map: ProjectMap;
};

const keyFiles = (p: Project) =>
  p.files
    .filter((f) =>
      /(^|\/)(package\.json|README\.md|main\.[jt]sx?|index\.[jt]sx?|app\.[jt]sx?|router\.[jt]sx?|vite\.config\.[jt]s|__root\.tsx)$/i.test(
        f.path,
      ),
    )
    .filter((f) => !/node_modules/.test(f.path))
    .slice(0, 4)
    .map((f) => ({ path: f.path, content: f.content.slice(0, 6000) }));

export function DevEnginePanel() {
  const [project, setProject] = useState<Project | null>(null);
  const [tool, setTool] = useState<Tool>("arquitetura");
  return (
    <div className="space-y-4">
      <LoadProject onLoaded={setProject} project={project} />
      {project ? (
        <>
          <div className="flex gap-1 overflow-x-auto rounded-xl border border-white/10 bg-black/20 p-1 text-xs">
            {TOOLS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTool(t.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 ${tool === t.id ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"}`}
              >
                <t.icon className="size-3.5" strokeWidth={1.75} />
                {t.label}
              </button>
            ))}
          </div>
          {tool === "arquitetura" && <ArchitectureTool p={project} />}
          {tool === "revisao" && <ReviewTool p={project} />}
          {tool === "bug" && <BugTool p={project} />}
          {tool === "testes" && <TestsTool p={project} />}
          {tool === "docs" && <DocsTool p={project} />}
          {tool === "deps" && <DepsTool p={project} />}
        </>
      ) : (
        <EmptyState
          icon={Code2}
          title="Carregue um projeto para começar"
          hint="ZIP do projeto ou link do GitHub. O código é aberto no seu aparelho e nada é executado."
        />
      )}
    </div>
  );
}

function LoadProject({
  onLoaded,
  project,
}: {
  onLoaded: (p: Project) => void;
  project: Project | null;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [gh, setGh] = useState("");
  const fetchGh = useServerFn(secFetchGithub);
  const m = useMutation({
    mutationFn: async (source: "zip" | "github") => {
      let bytes: Uint8Array;
      let name: string;
      let repo: string | null = null;
      if (source === "zip") {
        const f = fileRef.current?.files?.[0];
        if (!f) throw new Error("Escolha o ZIP do projeto.");
        bytes = new Uint8Array(await f.arrayBuffer());
        name = f.name.replace(/\.zip$/i, "");
      } else {
        const r = await fetchGh({ data: { url: gh.trim() } });
        bytes = base64ToBytes(r.zipBase64);
        name = r.name;
        repo = r.name;
      }
      const { files } = await unzipToFiles(bytes);
      if (!files.length) throw new Error("Nenhum arquivo de código encontrado.");
      return { name, source, repo, files, map: mapProject(files) } as Project;
    },
    onSuccess: (p) => {
      onLoaded(p);
      toast.success(`${p.name}: ${p.files.length} arquivos carregados`);
    },
    onError: (e: any) => toast.error(e?.message ?? "Não deu para abrir"),
  });
  return (
    <Panel
      title={project ? `Projeto: ${project.name}` : "Carregar projeto"}
      icon={FileArchive}
      action={
        project ? (
          <span className="text-[11px] text-muted-foreground">
            {project.files.length} arquivos · {project.map.lines.toLocaleString("pt-BR")} linhas
          </span>
        ) : null
      }
    >
      <div className="flex flex-col gap-2 lg:flex-row">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".zip,application/zip"
            className="min-w-0 flex-1 text-xs"
          />
          <button
            onClick={() => m.mutate("zip")}
            disabled={m.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
          >
            {m.isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <FileArchive className="size-3.5" />
            )}
            Abrir ZIP
          </button>
        </div>
        <div className="flex flex-1 items-center gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-3 py-2">
            <Github className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              value={gh}
              onChange={(e) => setGh(e.target.value)}
              placeholder="ou https://github.com/dono/repo"
              className="w-full bg-transparent text-xs outline-none"
            />
          </label>
          <button
            onClick={() => m.mutate("github")}
            disabled={m.isPending || !gh.trim()}
            className="shrink-0 rounded-lg border border-white/10 px-3 py-2 text-xs hover:bg-white/5 disabled:opacity-50"
          >
            Abrir
          </button>
        </div>
      </div>
    </Panel>
  );
}

/* ------------------------------- Arquitetura ------------------------------ */
function ArchitectureTool({ p }: { p: Project }) {
  const explain = useServerFn(devExplain);
  const [md, setMd] = useState<{ markdown: string; model: string } | null>(null);
  const m = useMutation({
    mutationFn: () => explain({ data: { map: mapToText(p.map), files: keyFiles(p) } }),
    onSuccess: setMd,
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const map = p.map;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Code2} label="Arquivos" value={map.files} />
        <StatTile icon={Layers} label="Linhas" value={map.lines.toLocaleString("pt-BR")} />
        <StatTile
          icon={FlaskConical}
          label="Arquivos de teste"
          value={map.tests}
          tone={map.tests ? "ok" : "warn"}
        />
        <StatTile icon={Bug} label="TODO / FIXME" value={map.todos.length} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Tecnologias" icon={Sparkles}>
          <div className="flex flex-wrap gap-1.5">
            {map.frameworks.length ? (
              map.frameworks.map((f) => (
                <span
                  key={f}
                  className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] text-primary"
                >
                  {f}
                </span>
              ))
            ) : (
              <span className="text-xs text-muted-foreground">Não detectadas</span>
            )}
          </div>
          <ul className="mt-3 space-y-1 text-xs">
            {map.languages.slice(0, 6).map((l) => (
              <li key={l.name} className="flex justify-between">
                <span>{l.name}</span>
                <span className="tabular-nums text-muted-foreground">
                  {l.files} arq. · {l.lines.toLocaleString("pt-BR")}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Pastas" icon={Layers}>
          <ul className="space-y-1 text-xs">
            {map.folders.slice(0, 10).map((f) => (
              <li key={f.path} className="flex justify-between gap-2">
                <span className="truncate font-mono">{f.path}</span>
                <span className="tabular-nums text-muted-foreground">{f.files}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Maiores arquivos" icon={Code2}>
          <ul className="space-y-1 text-xs">
            {map.largest.slice(0, 8).map((f) => (
              <li key={f.path} className="flex justify-between gap-2">
                <span className="truncate font-mono">{f.path}</span>
                <span className="tabular-nums text-muted-foreground">{f.lines}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <Panel
        title="Explicação da arquitetura"
        icon={Sparkles}
        action={
          <button
            onClick={() => m.mutate()}
            disabled={m.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
          >
            {m.isPending ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <Sparkles className="size-3" />
            )}
            {md ? "Explicar de novo" : "Explicar com IA"}
          </button>
        }
      >
        {md ? (
          <>
            <div className="prose-sm text-sm">
              <Markdown>{md.markdown}</Markdown>
            </div>
            <p className="mt-2 text-[10.5px] text-muted-foreground">Modelo: {md.model}</p>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">
            A IA recebe só o mapa acima e até 4 arquivos-chave (package.json, entrada, rotas), não o
            projeto todo.
          </p>
        )}
      </Panel>
      {map.routes.length > 0 && (
        <Panel title={`Rotas e páginas (${map.routes.length})`} icon={Layers}>
          <div className="flex flex-wrap gap-1">
            {map.routes.slice(0, 60).map((r) => (
              <span
                key={r}
                className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground"
              >
                {r}
              </span>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}

/* --------------------------------- Revisão -------------------------------- */
function FilePicker({
  p,
  selected,
  setSelected,
  max,
}: {
  p: Project;
  selected: string[];
  setSelected: (v: string[]) => void;
  max: number;
}) {
  const [q, setQ] = useState("");
  const matches = useMemo(
    () =>
      p.files
        .filter((f) => /\.(m?[jt]sx?|py|vue|svelte|sql|php|go|rb)$/.test(f.path))
        .filter((f) => !q || f.path.toLowerCase().includes(q.toLowerCase()))
        .slice(0, 40),
    [p, q],
  );
  return (
    <div className="space-y-2">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Buscar arquivo (ex.: login, api, Header)"
        className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none"
      />
      <div className="max-h-48 space-y-0.5 overflow-y-auto rounded-lg border border-white/[0.06] p-1">
        {matches.map((f) => {
          const on = selected.includes(f.path);
          return (
            <label
              key={f.path}
              className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-[11px] hover:bg-white/5"
            >
              <input
                type="checkbox"
                checked={on}
                disabled={!on && selected.length >= max}
                onChange={(e) =>
                  setSelected(
                    e.target.checked ? [...selected, f.path] : selected.filter((x) => x !== f.path),
                  )
                }
              />
              <span className="truncate font-mono">{f.path}</span>
            </label>
          );
        })}
      </div>
      <p className="text-[10.5px] text-muted-foreground">
        {selected.length}/{max} selecionados
      </p>
    </div>
  );
}

const SEV: Record<string, string> = {
  alta: "border-destructive/30 bg-destructive/10 text-destructive",
  media:
    "border-[var(--color-warning)]/30 bg-[var(--color-warning)]/10 text-[var(--color-warning)]",
  baixa: "border-primary/25 bg-primary/10 text-primary",
};

function ReviewTool({ p }: { p: Project }) {
  const review = useServerFn(devReview);
  const [selected, setSelected] = useState<string[]>(() =>
    p.map.largest.slice(0, 3).map((f) => f.path),
  );
  const [focus, setFocus] = useState("");
  const m = useMutation({
    mutationFn: () =>
      review({
        data: {
          files: p.files
            .filter((f) => selected.includes(f.path))
            .map((f) => ({ path: f.path, content: f.content.slice(0, 14_000) })),
          focus,
        },
      }),
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const r = m.data;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <Panel title="O que revisar" icon={ScanSearch}>
        <FilePicker p={p} selected={selected} setSelected={setSelected} max={6} />
        <input
          value={focus}
          onChange={(e) => setFocus(e.target.value)}
          placeholder="Foco (opcional): performance, acessibilidade, tipos…"
          className="mt-2 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none"
        />
        <button
          onClick={() => m.mutate()}
          disabled={m.isPending || !selected.length}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
        >
          {m.isPending ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <ScanSearch className="size-3.5" />
          )}
          Revisar com IA
        </button>
      </Panel>
      <Panel title="Resultado" icon={Sparkles}>
        {!r ? (
          <p className="text-xs text-muted-foreground">
            Escolha até 6 arquivos. A revisão procura bugs, qualidade, performance, acessibilidade e
            segurança. São pistas: confira no código antes de mudar.
          </p>
        ) : (
          <div className="space-y-2">
            {r.summary && <p className="text-xs">{r.summary}</p>}
            {r.raw && (
              <pre className="whitespace-pre-wrap text-[11px] text-muted-foreground">{r.raw}</pre>
            )}
            {r.findings.length === 0 && !r.raw && (
              <p className="text-xs text-muted-foreground">Nada relevante encontrado.</p>
            )}
            <ul className="space-y-2">
              {r.findings.map((f: any, i: number) => (
                <li key={i} className="rounded-xl border border-white/[0.07] bg-black/25 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${SEV[f.severity] ?? SEV.baixa}`}
                    >
                      {f.severity}
                    </span>
                    <span className="text-[10px] text-muted-foreground">{f.type}</span>
                  </div>
                  <p className="mt-1 text-xs font-semibold">{f.title}</p>
                  <p className="font-mono text-[10.5px] text-muted-foreground">
                    {f.file}
                    {f.line ? `:${f.line}` : ""}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    <b className="text-foreground">Como resolver:</b> {f.fix}
                  </p>
                </li>
              ))}
            </ul>
            <p className="text-[10.5px] text-muted-foreground">Modelo: {r.model}</p>
          </div>
        )}
      </Panel>
    </div>
  );
}

/* ------------------------------- Corrigir bug ------------------------------ */
function BugTool({ p }: { p: Project }) {
  const fix = useServerFn(devFix);
  const openPr = useServerFn(devOpenPr);
  const [problem, setProblem] = useState("");
  const [log, setLog] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const suggested = useMemo(
    () =>
      problem.length > 8 || log.length > 8
        ? findRelevantFiles(p.files, `${problem}\n${log}`, 4)
        : [],
    [p, problem, log],
  );
  const chosen = selected.length ? selected : suggested.map((f) => f.path);
  const m = useMutation({
    mutationFn: () =>
      fix({
        data: {
          problem,
          log,
          files: p.files
            .filter((f) => chosen.includes(f.path))
            .map((f) => ({ path: f.path, content: f.content.slice(0, 20_000) })),
        },
      }),
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const pr = useMutation({
    mutationFn: () =>
      openPr({
        data: {
          repo: p.repo!,
          title: `Correção: ${problem.slice(0, 80)}`,
          body: `Gerado pelo Motor de desenvolvimento da Nexus.\n\n**Problema:** ${problem}\n\n**Diagnóstico:** ${m.data?.diagnosis ?? ""}\n\n**Como testar:** ${m.data?.howToTest ?? ""}\n\nRevise antes de fazer merge.`,
          changes: (m.data?.changes ?? []).map((c: any) => ({ path: c.path, content: c.content })),
        },
      }),
    onSuccess: (r) => {
      toast.success("Pull request aberto");
      window.open(r.url, "_blank", "noopener");
    },
    onError: (e: any) => toast.error(e?.message ?? "Não deu para abrir o PR"),
  });
  const r = m.data;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <Panel title="Qual é o problema?" icon={Bug}>
        <textarea
          value={problem}
          onChange={(e) => setProblem(e.target.value)}
          rows={3}
          placeholder="Ex.: ao cancelar o agendamento, a lista não atualiza"
          className="w-full rounded-lg border border-white/10 bg-black/30 p-3 text-xs outline-none"
        />
        <textarea
          value={log}
          onChange={(e) => setLog(e.target.value)}
          rows={4}
          placeholder="Cole aqui o erro / log / stack trace (opcional, ajuda muito)"
          className="mt-2 w-full rounded-lg border border-white/10 bg-black/30 p-3 font-mono text-[11px] outline-none"
        />
        <p className="mt-3 text-[11px] text-muted-foreground">
          Arquivos que vão para a IA{" "}
          {selected.length ? "(escolhidos por você)" : "(achados pelo problema/log)"}:
        </p>
        <ul className="mt-1 space-y-0.5">
          {chosen.map((c) => (
            <li key={c} className="truncate font-mono text-[11px]">
              {c}
            </li>
          ))}
          {!chosen.length && (
            <li className="text-[11px] text-muted-foreground">descreva o problema…</li>
          )}
        </ul>
        <details className="mt-2">
          <summary className="cursor-pointer text-[11px] text-primary">
            Escolher os arquivos na mão
          </summary>
          <div className="mt-2">
            <FilePicker p={p} selected={selected} setSelected={setSelected} max={5} />
          </div>
        </details>
        <button
          onClick={() => m.mutate()}
          disabled={m.isPending || problem.trim().length < 5 || !chosen.length}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
        >
          {m.isPending ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Bug className="size-3.5" />
          )}
          Propor correção
        </button>
      </Panel>
      <Panel title="Correção proposta" icon={Sparkles}>
        {!r ? (
          <p className="text-xs text-muted-foreground">
            A IA devolve o diagnóstico e só os arquivos que precisam mudar, inteiros. Você vê a
            diferença linha a linha, baixa os arquivos corrigidos ou abre um pull request.
          </p>
        ) : (
          <div className="space-y-3">
            <div>
              <p className="nx-eyebrow">Diagnóstico</p>
              <p className="mt-1 whitespace-pre-wrap text-xs">{r.diagnosis}</p>
            </div>
            {r.changes.map((c: any) => {
              const before = p.files.find((f) => f.path === c.path)?.content ?? "";
              const diff = lineDiff(before, c.content);
              return (
                <div key={c.path} className="rounded-xl border border-white/[0.07] bg-black/25">
                  <p className="border-b border-white/[0.06] px-3 py-2 font-mono text-[11px]">
                    {c.path}
                  </p>
                  {c.why && <p className="px-3 pt-2 text-[11px] text-muted-foreground">{c.why}</p>}
                  <pre className="max-h-72 overflow-auto p-3 font-mono text-[10.5px] leading-relaxed">
                    {diff.map((d, i) => (
                      <div
                        key={i}
                        className={
                          d.t === "+"
                            ? "bg-[oklch(0.74_0.17_150/0.12)] text-[oklch(0.85_0.12_150)]"
                            : d.t === "-"
                              ? "bg-destructive/10 text-destructive"
                              : "text-muted-foreground"
                        }
                      >
                        {d.t} {d.s}
                      </div>
                    ))}
                  </pre>
                </div>
              );
            })}
            {r.changes.length === 0 && (
              <p className="text-xs text-muted-foreground">
                Nenhuma mudança segura proposta — veja o diagnóstico.
              </p>
            )}
            {r.howToTest && (
              <p className="text-[11px] text-muted-foreground">
                <b className="text-foreground">Como testar:</b> {r.howToTest}
              </p>
            )}
            {r.changes.length > 0 && (
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => downloadZip(`${p.name}-correcao.zip`, r.changes)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground"
                >
                  <Download className="size-3.5" />
                  Baixar arquivos corrigidos
                </button>
                {p.repo && (
                  <button
                    onClick={() => pr.mutate()}
                    disabled={pr.isPending}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs hover:bg-white/5 disabled:opacity-50"
                  >
                    {pr.isPending ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <GitPullRequest className="size-3.5 text-primary" />
                    )}
                    Abrir pull request
                  </button>
                )}
              </div>
            )}
            <p className="text-[10.5px] text-muted-foreground">
              Modelo: {r.model} · revise antes de usar.
            </p>
          </div>
        )}
      </Panel>
    </div>
  );
}

/* ---------------------------------- Testes --------------------------------- */
function TestsTool({ p }: { p: Project }) {
  const gen = useServerFn(devTests);
  const [selected, setSelected] = useState<string[]>([]);
  const target = selected[0];
  const m = useMutation({
    mutationFn: () => {
      const f = p.files.find((x) => x.path === target)!;
      return gen({
        data: {
          file: { path: f.path, content: f.content.slice(0, 20_000) },
          framework: p.map.testFramework,
          testPath: testPathFor(f.path, p.map.testFramework),
        },
      });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <Panel title="Arquivo para testar" icon={FlaskConical}>
        <p className="mb-2 text-[11px] text-muted-foreground">
          Framework detectado:{" "}
          <b className="text-foreground">{p.map.testFramework ?? "nenhum (usa vitest)"}</b> ·{" "}
          {p.map.tests} arquivo(s) de teste no projeto.
        </p>
        <FilePicker p={p} selected={selected} setSelected={setSelected} max={1} />
        <button
          onClick={() => m.mutate()}
          disabled={m.isPending || !target}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
        >
          {m.isPending ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <FlaskConical className="size-3.5" />
          )}
          Gerar testes
        </button>
      </Panel>
      <Panel
        title={m.data ? m.data.path : "Testes gerados"}
        icon={Code2}
        action={
          m.data ? (
            <button
              onClick={() => downloadText(m.data!.path.split("/").pop()!, m.data!.content)}
              className="inline-flex items-center gap-1 text-xs text-primary"
            >
              <Download className="size-3.5" /> Baixar
            </button>
          ) : null
        }
      >
        {m.data ? (
          <>
            <pre className="max-h-[60vh] overflow-auto rounded-lg bg-black/40 p-3 font-mono text-[10.5px]">
              {m.data.content}
            </pre>
            <p className="mt-2 text-[10.5px] text-muted-foreground">
              Modelo: {m.data.model}. Rode os testes no seu projeto ({m.data.framework}) e ajuste o
              que precisar.
            </p>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">Escolha um arquivo e gere os testes.</p>
        )}
      </Panel>
    </div>
  );
}

/* ------------------------------- Documentação ------------------------------ */
function DocsTool({ p }: { p: Project }) {
  const gen = useServerFn(devDocs);
  const m = useMutation({
    mutationFn: () => gen({ data: { map: mapToText(p.map), files: keyFiles(p) } }),
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  return (
    <Panel
      title="README do projeto"
      icon={BookText}
      action={
        <div className="flex gap-2">
          {m.data && (
            <button
              onClick={() => downloadText("README.md", m.data!.markdown)}
              className="inline-flex items-center gap-1 text-xs text-primary"
            >
              <Download className="size-3.5" /> Baixar
            </button>
          )}
          <button
            onClick={() => m.mutate()}
            disabled={m.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
          >
            {m.isPending ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <Sparkles className="size-3" />
            )}
            {m.data ? "Gerar de novo" : "Gerar README"}
          </button>
        </div>
      }
    >
      {m.data ? (
        <>
          <div className="text-sm">
            <Markdown>{m.data.markdown}</Markdown>
          </div>
          <p className="mt-2 text-[10.5px] text-muted-foreground">Modelo: {m.data.model}</p>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">
          Gera o README com tecnologias, instalação (scripts reais), variáveis de ambiente (só os
          nomes) e estrutura de pastas.
        </p>
      )}
    </Panel>
  );
}

/* ------------------------------- Dependências ------------------------------ */
function DepsTool({ p }: { p: Project }) {
  const outdated = useServerFn(devOutdated);
  const vulns = useServerFn(secCheckDeps);
  const deps = useMemo(() => extractDependencies(p.files), [p]);
  const npm = deps.filter((d) => d.ecosystem === "npm");
  const m = useMutation({
    mutationFn: async () => {
      const [o, v] = await Promise.all([
        outdated({
          data: { deps: npm.slice(0, 150).map((d) => ({ name: d.name, version: d.version })) },
        }),
        vulns({ data: { deps } }),
      ]);
      return { outdated: o.outdated, vulns: v.findings };
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const JUMP: Record<string, string> = {
    major: "text-destructive",
    minor: "text-[var(--color-warning)]",
    patch: "text-muted-foreground",
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => m.mutate()}
          disabled={m.isPending || !deps.length}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
        >
          {m.isPending ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Package className="size-3.5" />
          )}
          Verificar {deps.length} dependências
        </button>
        <span className="text-[11px] text-muted-foreground">
          Versões pelo registro público do npm e falhas conhecidas pela base OSV.
        </span>
      </div>
      {m.data && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title={`Desatualizadas (${m.data.outdated.length})`} icon={Package}>
            {m.data.outdated.length === 0 ? (
              <p className="text-xs text-muted-foreground">Tudo em dia.</p>
            ) : (
              <ul className="space-y-1 text-xs">
                {m.data.outdated.map((d) => (
                  <li key={d.name} className="flex justify-between gap-2">
                    <span className="truncate font-mono">{d.name}</span>
                    <span className={`shrink-0 tabular-nums ${JUMP[d.jump]}`}>
                      {d.current} → {d.latest} ({d.jump})
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-[10.5px] text-muted-foreground">
              "major" pode quebrar compatibilidade: atualize com calma e rode os testes.
            </p>
          </Panel>
          <Panel title={`Com falha conhecida (${m.data.vulns.length})`} icon={Bug}>
            {m.data.vulns.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nenhuma vulnerabilidade conhecida.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {m.data.vulns.map((v: any) => (
                  <li key={v.id}>
                    <p className="font-semibold">{v.title}</p>
                    <p className="text-[11px] text-muted-foreground">{v.fix}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
