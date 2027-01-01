// Modo projeto no chat: botões do plano e a construção ao vivo (linha do tempo + prévia + entrega).
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Check,
  ChevronDown,
  CircleAlert,
  Download,
  FileCode2,
  Hammer,
  ImageIcon,
  Loader2,
  Monitor,
  PencilLine,
  Maximize2,
  ShieldCheck,
  Smartphone,
  ThumbsUp,
  Wrench,
  X,
} from "lucide-react";
import { projectApprove, projectCancel, projectRetry, projectStatus } from "@/lib/nexus/build-chat.functions";
import { buildApprove } from "@/lib/nexus/build.functions";

// V75: spinner que cicla vários quadrinhos (igual barra de status de terminal), não só girando
const SPIN_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
function LiveSpinner({ className = "" }: { className?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % SPIN_FRAMES.length), 90);
    return () => clearInterval(t);
  }, []);
  return (
    <span className={`inline-block w-3 shrink-0 text-center font-mono leading-none text-primary ${className}`} aria-hidden>
      {SPIN_FRAMES[i]}
    </span>
  );
}

export function ProjectPlanActions({
  messageId,
  approved,
  onMessage,
}: {
  messageId: number;
  approved: boolean;
  onMessage?: (msg: any | null) => void;
}) {
  const fn = useServerFn(projectApprove);
  const go = useMutation({
    mutationFn: () => fn({ data: { messageId } }),
    onSuccess: (r) => onMessage?.(r.message),
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  if (approved)
    return (
      <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-[oklch(0.8_0.16_150)]">
        <Check className="size-3.5" /> Plano aprovado
      </p>
    );
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <button
        onClick={() => go.mutate()}
        disabled={go.isPending}
        className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60"
      >
        {go.isPending ? <Loader2 className="size-4 animate-spin" /> : <Hammer className="size-4" />}
        Aprovar e construir
      </button>
      <button
        onClick={() => onMessage?.(null)}
        disabled={go.isPending}
        className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-4 py-2 text-sm hover:bg-white/[0.06]"
      >
        <PencilLine className="size-4" /> Ajustar (escreva abaixo)
      </button>
    </div>
  );
}

const ICON: Record<string, typeof Hammer> = {
  step: Hammer,
  file: FileCode2,
  test: Check,
  fix: Wrench,
  image: ImageIcon,
  preview: Monitor,
  done: Check,
  info: CircleAlert,
};

// V51: UM cartão por projeto. Ajustes e refações atualizam o cartão onde o projeto começou;
// as mensagens seguintes só avisam e levam até ele (nada de uma prévia embaixo da outra).
const cardOwners = new Map<string, { order: number; el?: HTMLElement | null }>();
const ownerListeners = new Set<() => void>();
function claimCard(root: string, order: number) {
  const cur = cardOwners.get(root);
  if (!cur || order < cur.order) {
    cardOwners.set(root, { order });
    ownerListeners.forEach((f) => f());
  }
}
function useOwnerTick() {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set((n) => n + 1);
    ownerListeners.add(f);
    return () => {
      ownerListeners.delete(f);
    };
  }, []);
}

export function ProjectLive({ jobId, conversationId, onMessage, order = 0 }: { jobId: string; conversationId?: string | null; onMessage?: (msg: any) => void; order?: number }) {
  useOwnerTick();
  const cardRef = useRef<HTMLDivElement>(null);
  const fn = useServerFn(projectStatus);
  const retryFn = useServerFn(projectRetry);
  const retry = useMutation({
    // V62.8: refaz o build que está NA TELA (o mais novo, que falhou) — não o raiz, que pode estar "succeeded"
    mutationFn: (rid: string) => retryFn({ data: { jobId: rid, conversationId: conversationId! } }),
    onSuccess: (r) => onMessage?.(r.message),
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const approveFn = useServerFn(buildApprove);
  // V63.7: cancelar o pedido em andamento (na fila ou construindo)
  const cancelFn = useServerFn(projectCancel);
  const cancel = useMutation({
    mutationFn: (jid: string) => cancelFn({ data: { jobId: jid } }),
    onSuccess: () => q.refetch(),
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const q = useQuery({
    queryKey: ["project-live", jobId],
    queryFn: () => fn({ data: { id: jobId } }),
    refetchInterval: (query) => {
      const d = query.state.data as any;
      // continua olhando enquanto há pedido anotado esperando virar ajuste
      // V75: atualiza mais rápido enquanto constrói, pra as etapas aparecerem quase em tempo real
      return !d || ["queued", "running"].includes(d.status) || (d.queuedCount > 0 && !d.nextMessage) ? 2000 : false;
    },
  });
  const [device, setDevice] = useState<"desktop" | "celular">("desktop");
  // V62.9: prévia em tela cheia DENTRO do app (com botão Voltar) — no app instalado não tem a barra do navegador pra sair
  const [full, setFull] = useState(false);
  const [openCode, setOpenCode] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [approved, setApproved] = useState(false);
  const listRef = useRef<HTMLOListElement>(null);
  const d = q.data;
  const running = !d || ["queued", "running"].includes(d.status);
  const shownNext = useRef<number | null>(null);
  const sawRunning = useRef(false);
  if (running && d) sawRunning.current = true;
  useEffect(() => {
    const nm = d?.nextMessage;
    // só quando a construção terminou com a tela aberta (ao recarregar, a mensagem já vem na conversa)
    if (nm && sawRunning.current && shownNext.current !== nm.id) {
      shownNext.current = nm.id;
      onMessage?.(nm);
    }
  }, [d?.nextMessage, onMessage]);
  useEffect(() => {
    if (running) listRef.current?.lastElementChild?.scrollIntoView({ block: "nearest" });
  }, [d?.events.length, running]);
  const ok = useMutation({
    mutationFn: () => approveFn({ data: { id: jobId, approved: true } }),
    onSuccess: () => {
      setApproved(true);
      toast.success("Virou estudo: os próximos projetos aprendem com este (sem copiar o código).");
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const root = (d as any)?.rootId as string | undefined;
  const ownerKey = root ? `${conversationId ?? ""}:${root}` : "";
  useEffect(() => {
    if (ownerKey) claimCard(ownerKey, order);
  }, [ownerKey, order]);
  useEffect(() => {
    const o = ownerKey ? cardOwners.get(ownerKey) : undefined;
    if (o && o.order === order) o.el = cardRef.current;
  });
  if (!d) return <Loader2 className="mt-2 size-4 animate-spin text-muted-foreground" />;
  const owner = ownerKey ? cardOwners.get(ownerKey) : undefined;
  if (owner && owner.order < order) {
    const busy = ["queued", "running"].includes(d.status);
    // V57.5: aqui embaixo (onde você está conversando) aparece AO VIVO quem da equipe está trabalhando e o que fez
    const recent = (d.events as any[]).slice(-4);
    const who = [...(d.events as any[])].reverse().find((e) => e.agent)?.agent as string | undefined;
    return (
      <div className="mt-2 rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-xs">
        <div className="flex items-center gap-2">
          {busy ? <Loader2 className="size-3.5 animate-spin text-primary" /> : <Check className="size-3.5 text-[oklch(0.8_0.16_150)]" />}
          <b className="text-primary">{busy ? (who ? `${who} trabalhando` : "Na fila") : "Pronto"}</b>
          <button type="button" onClick={() => owner.el?.scrollIntoView({ behavior: "smooth", block: "start" })} className="ml-auto text-[11px] text-muted-foreground hover:text-foreground">
            ver prévia no cartão ↑
          </button>
        </div>
        {recent.length ? (
          <ol className="mt-1.5 grid gap-0.5 text-[11px] text-muted-foreground">
            {recent.map((e, i) => (
              <li key={i} className={i === recent.length - 1 ? "text-foreground" : ""}>
                {e.agent ? <span className="text-primary/80">{e.agent}: </span> : null}
                {String(e.text).slice(0, 160)}
              </li>
            ))}
          </ol>
        ) : null}
      </div>
    );
  }
  const events = showAll ? d.events : d.events.slice(-12);
  const secs = Math.round(((d.finishedAt ? new Date(d.finishedAt).getTime() : Date.now()) - new Date(d.startedAt).getTime()) / 1000);
  return (
    <div ref={cardRef} className="mt-3 overflow-hidden rounded-2xl border border-white/10 bg-black/25">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.07] px-3 py-2 text-xs">
        {running ? <Loader2 className="size-3.5 animate-spin text-primary" /> : d.status === "failed" ? <CircleAlert className="size-3.5 text-destructive" /> : <Check className="size-3.5 text-[oklch(0.8_0.16_150)]" />}
        <b className="truncate">{d.name}</b>
        <span className="text-muted-foreground">
          {running ? d.stage ?? "na fila" : d.status === "failed" ? "falhou" : d.buildOk ? "pronto" : "entregue com erro de build"} · {Math.floor(secs / 60)}min {secs % 60}s
        </span>
        {running && (
          <button
            onClick={() => cancel.mutate(d.id)}
            disabled={cancel.isPending}
            className="ml-auto inline-flex items-center gap-1 rounded-full border border-white/15 px-2.5 py-1 text-[11px] text-muted-foreground hover:bg-white/[0.06] hover:text-foreground disabled:opacity-60"
          >
            {cancel.isPending ? <Loader2 className="size-3 animate-spin" /> : <X className="size-3" />} Cancelar
          </button>
        )}
      </div>

      {/* V75: linha AO VIVO do que ela está fazendo AGORA (o passo/ação mais recente), com pulso, igual barra de status */}
      {running && (
        <p className="flex items-center gap-2 border-b border-white/[0.07] px-3 py-1.5 text-[11px] text-foreground" aria-live="polite">
          <LiveSpinner />
          <span className="truncate">{String((d.events as any[])[d.events.length - 1]?.text ?? d.stage ?? "começando…").slice(0, 160)}</span>
          <span className="ml-0.5 inline-flex shrink-0 gap-0.5">
            <span className="size-1 animate-bounce rounded-full bg-primary/70 [animation-delay:-0.3s]" />
            <span className="size-1 animate-bounce rounded-full bg-primary/70 [animation-delay:-0.15s]" />
            <span className="size-1 animate-bounce rounded-full bg-primary/70" />
          </span>
        </p>
      )}

      {running && d.queuedCount > 0 && (
        <p className="border-b border-white/[0.07] px-3 py-1.5 text-[11px] text-primary">
          {d.queuedCount} pedido(s) anotado(s): começo o ajuste assim que esta versão terminar.
        </p>
      )}

      {running && !d.events.length && Date.now() - new Date(d.startedAt).getTime() > 6 * 60_000 && (
        <p className="px-3 py-2 text-[11px] text-[var(--color-warning)]">
          A máquina do GitHub ainda não começou. Se continuar assim, abra o GitHub → Actions → "Nexus Projeto" e me mande o print do erro.
        </p>
      )}
      {d.events.length > 0 && (
        <div className="px-3 py-2">
          {d.events.length > 12 && (
            <button onClick={() => setShowAll(!showAll)} className="mb-1 text-[10.5px] text-muted-foreground">
              {showAll ? "mostrar só as últimas" : `ver as ${d.events.length} etapas`}
            </button>
          )}
          <ol ref={listRef} className="max-h-64 space-y-1 overflow-auto text-xs">
            {events.map((e, i) => {
              const Icon = ICON[e.kind] ?? Hammer;
              const idx = showAll ? i : d.events.length - events.length + i;
              const prev = idx > 0 ? (d.events[idx - 1] as any)?.agent : undefined;
              const agent = (e as any).agent as string | undefined;
              return (
                <li key={idx}>
                  {/* V57.1: quem da equipe está trabalhando */}
                  {agent && agent !== prev ? (
                    <div className="mb-1 mt-2 flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-primary">
                      <span className="size-1.5 rounded-full bg-primary" /> {agent}
                    </div>
                  ) : null}
                  <div className="flex items-start gap-2">
                    <Icon className={`mt-0.5 size-3.5 shrink-0 ${e.kind === "fix" || e.kind === "info" ? "text-[var(--color-warning)]" : e.kind === "test" || e.kind === "done" ? "text-[oklch(0.8_0.16_150)]" : "text-primary"}`} />
                    <span className="min-w-0 flex-1">
                      {e.text}
                      {e.files?.length ? <span className="block truncate font-mono text-[10.5px] text-muted-foreground">{e.files.join(" · ")}</span> : null}
                    </span>
                    {e.code ? (
                      <button onClick={() => setOpenCode(openCode === idx ? null : idx)} className="shrink-0 text-[10.5px] text-primary">
                        <ChevronDown className={`inline size-3 transition ${openCode === idx ? "rotate-180" : ""}`} /> código
                      </button>
                    ) : null}
                  </div>
                  {openCode === idx && e.code ? (
                    <pre className="mt-1 max-h-60 overflow-auto rounded-lg bg-black/50 p-2 font-mono text-[10.5px] leading-snug">
                      {e.path ? <span className="text-muted-foreground">{e.path}{"\n"}</span> : null}
                      {e.code}
                    </pre>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {d.preview ? (
        <div className="border-t border-white/[0.07] p-2">
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-muted-foreground">{running ? "Prévia ao vivo" : "Prévia"}</span>
            <button onClick={() => setDevice("desktop")} className={`inline-flex items-center gap-1 rounded px-2 py-0.5 ${device === "desktop" ? "bg-primary/15 text-primary" : "text-muted-foreground"}`}>
              <Monitor className="size-3" /> Computador
            </button>
            <button onClick={() => setDevice("celular")} className={`inline-flex items-center gap-1 rounded px-2 py-0.5 ${device === "celular" ? "bg-primary/15 text-primary" : "text-muted-foreground"}`}>
              <Smartphone className="size-3" /> Celular
            </button>
            <button onClick={() => setFull(true)} className="ml-auto inline-flex items-center gap-1 text-primary">
              <Maximize2 className="size-3" /> Tela cheia
            </button>
            <a href={d.preview} target="_blank" rel="noopener noreferrer" className="text-muted-foreground">
              nova aba
            </a>
          </div>
          <div className="flex justify-center overflow-hidden rounded-lg bg-white">
            <iframe
              key={d.previewVersion}
              src={`${d.preview}?v=${d.previewVersion}`}
              title={`Prévia de ${d.name}`}
              sandbox="allow-scripts allow-forms allow-popups allow-modals"
              className="block border-0"
              style={device === "desktop" ? { width: "100%", height: 520 } : { width: 390, maxWidth: "100%", height: 700 }}
            />
          </div>
        </div>
      ) : running ? (
        <p className="border-t border-white/[0.07] px-3 py-2 text-[11px] text-muted-foreground">A prévia aparece aqui assim que a primeira etapa ficar pronta.</p>
      ) : null}

      {/* V62.9: prévia em tela cheia com botão Voltar (no app instalado não há barra do navegador para sair) */}
      {full && d.preview ? (
        <div className="fixed inset-0 z-[100] flex flex-col bg-black" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
          <div
            className="flex items-center gap-2 border-b border-white/10 bg-black px-3 text-xs text-white"
            style={{ paddingTop: "calc(0.5rem + env(safe-area-inset-top))", paddingBottom: "0.5rem" }}
          >
            <button onClick={() => setFull(false)} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 font-semibold">
              <X className="size-4" /> Voltar
            </button>
            <span className="truncate text-white/60">{d.name}</span>
            <a href={d.preview} target="_blank" rel="noopener noreferrer" className="ml-auto text-primary">
              nova aba
            </a>
          </div>
          <iframe
            key={`full-${d.previewVersion}`}
            src={`${d.preview}?v=${d.previewVersion}`}
            title={`Prévia de ${d.name}`}
            sandbox="allow-scripts allow-forms allow-popups allow-modals"
            className="min-h-0 flex-1 border-0 bg-white"
          />
        </div>
      ) : null}

      {!running && (
        <div className="space-y-2 border-t border-white/[0.07] px-3 py-2 text-xs">
          {d.status === "failed" && (
            <div className="space-y-2">
              <p className="text-destructive">{d.error ?? "A construção falhou."}</p>
              {conversationId && (
                <button
                  onClick={() => retry.mutate(d.id)}
                  disabled={retry.isPending}
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 font-semibold text-primary-foreground disabled:opacity-60"
                >
                  {retry.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Hammer className="size-3.5" />} Tentar de novo
                </button>
              )}
            </div>
          )}
          {d.audit && (
            <p className="flex items-center gap-1.5 text-muted-foreground">
              <ShieldCheck className="size-3.5" /> Segurança: {d.audit.critica ?? 0} crítica · {d.audit.alta ?? 0} alta · {d.audit.media ?? 0} média
              {d.auditId ? " (relatório e PDF no Security Lab)" : ""}
            </p>
          )}
          {d.copy && <p className="text-muted-foreground">Código aprendido das referências: {d.copy.ratio}% das linhas (só a montagem; textos e dados são do cliente)</p>}
          <div className="flex flex-wrap gap-2">
            {d.zipUrl && (
              <a href={d.zipUrl} className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 font-semibold text-primary-foreground">
                <Download className="size-3.5" /> Baixar ZIP
              </a>
            )}
            {d.status === "succeeded" && d.buildOk && (
              <button
                onClick={() => ok.mutate()}
                disabled={ok.isPending || approved || d.approved}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 disabled:opacity-60"
              >
                <ThumbsUp className="size-3.5" /> {approved || d.approved ? "Virou estudo" : "Ficou bom"}
              </button>
            )}
          </div>
          {d.status === "succeeded" && <p className="text-[11px] text-muted-foreground">Quer mudar algo? É só escrever aqui na conversa.</p>}
        </div>
      )}
    </div>
  );
}
