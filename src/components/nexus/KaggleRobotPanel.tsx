// Tela do Kaggle na Nexus: o robô que clica "Run All" nas duas contas (cookies salvos, sem captcha).
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Power, Loader2, RefreshCw, Check, X, CircleAlert } from "lucide-react";
import { kaggleRobotStart, kaggleRobotStatus, kaggleRobotList } from "@/lib/nexus/kaggle-robot.functions";

const REASON: Record<string, string> = {
  sem_cookies: "sem cookies salvos",
  login_expirado: "login venceu — recapture os cookies",
  botao_run_all_nao_achado: "não achou o botão Run All",
};

export function KaggleRobotPanel() {
  const statusFn = useServerFn(kaggleRobotStatus);
  const listFn = useServerFn(kaggleRobotList);
  const startFn = useServerFn(kaggleRobotStart);
  const status = useQuery({ queryKey: ["kaggle-robot-status"], queryFn: () => statusFn() });
  const list = useQuery({
    queryKey: ["kaggle-robot-list"],
    queryFn: () => listFn(),
    refetchInterval: 10_000,
  });
  const start = useMutation({
    mutationFn: () => startFn(),
    onSuccess: () => {
      toast.success("Robô disparado — ligando os notebooks. Acompanhe abaixo.");
      list.refetch();
    },
    onError: (e: any) => toast.error(e.message),
  });

  const st = status.data as any;
  const rows = ((list.data as any)?.rows ?? []) as any[];
  const accounts = (st?.accounts ?? []) as any[];
  const anyCookies = accounts.some((a) => a.cookies > 0);

  return (
    <div className="space-y-4">
      <div className="nx-glass space-y-3 p-4">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
          <Power className="size-5 text-primary" /> Kaggle — ligar (robô)
        </h2>
        <p className="text-sm text-muted-foreground">
          O robô abre um navegador já logado (cookies salvos) e clica <b>Run All</b> nos teus notebooks
          das duas contas. Sem digitar login, sem captcha. Uma sessão do Kaggle dura ~12h.
        </p>

        {st && !st.ready ? (
          <p className="rounded-md border border-amber-500/40 px-3 py-2 text-xs text-amber-300">
            Falta o segredo <b>GITHUB_FILM_TOKEN</b> na Nexus (token do GitHub com permissão de Actions).
          </p>
        ) : null}

        {/* Estado de cada conta */}
        <div className="space-y-2">
          {accounts.map((a) => (
            <div key={a.slug} className="flex items-center justify-between rounded-md bg-input/50 px-3 py-2 text-sm">
              <span>{a.label}</span>
              {a.cookies > 0 ? (
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <Check className="size-4" /> cookies ok ({a.cookies})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-amber-400">
                  <CircleAlert className="size-4" /> sem cookies
                </span>
              )}
            </div>
          ))}
        </div>

        <button
          disabled={start.isPending || !anyCookies || (st && !st.ready)}
          onClick={() => start.mutate()}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          {start.isPending ? <Loader2 className="size-4 animate-spin" /> : <Power className="size-4" />}
          Ligar Kaggle agora
        </button>
        {!anyCookies ? (
          <p className="text-xs text-muted-foreground">
            Sem cookies salvos ainda — veja como configurar logo abaixo.
          </p>
        ) : null}
      </div>

      {/* Histórico */}
      <div className="flex items-center justify-between">
        <p className="nx-eyebrow">Últimas ligadas</p>
        <button onClick={() => list.refetch()} aria-label="Atualizar" className="text-muted-foreground">
          <RefreshCw className="size-4" />
        </button>
      </div>
      {!rows.length ? <p className="text-sm text-muted-foreground">Nenhuma ainda.</p> : null}
      <div className="space-y-2">
        {rows.map((r) => {
          const results = Array.isArray(r.meta?.results) ? r.meta.results : [];
          return (
            <article key={r.id} className="nx-glass space-y-1 p-3 text-sm">
              <p className="text-xs text-muted-foreground">
                {new Date(r.created_at).toLocaleString("pt-BR")} ·{" "}
                {r.status === "failed"
                  ? `falhou: ${r.error ?? ""}`
                  : r.status === "succeeded"
                    ? "pronto"
                    : (r.meta?.stage ?? "na fila")}
              </p>
              {results.map((x: any, i: number) => (
                <p key={i} className="flex items-center gap-1.5 text-xs">
                  {x.ok ? (
                    <Check className="size-3.5 text-emerald-400" />
                  ) : (
                    <X className="size-3.5 text-red-400" />
                  )}
                  <span>{x.user || x.slug}</span>
                  <span className="text-muted-foreground">
                    {x.ok ? (x.starting ? "ligando" : "clicado") : REASON[x.reason] ?? x.reason}
                  </span>
                </p>
              ))}
            </article>
          );
        })}
      </div>

      {/* Como configurar os cookies */}
      <div className="nx-glass space-y-2 p-4 text-sm">
        <p className="font-semibold">Como salvar o login (uma vez por conta)</p>
        <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
          <li>No PC, entra no <b>kaggle.com</b> logado na conta.</li>
          <li>Instala a extensão <b>Cookie-Editor</b> no navegador.</li>
          <li>Na aba do Kaggle, abre a Cookie-Editor e clica <b>Export</b> → <b>Export as JSON</b>.</li>
          <li>
            Cola o JSON no segredo da Nexus: <b>KAGGLE_COOKIES</b> (conta 1) ou{" "}
            <b>KAGGLE_HD_COOKIES</b> (conta 2).
          </li>
          <li>Pronto. Quando o login vencer (semanas), repete só esse passo.</li>
        </ol>
      </div>
    </div>
  );
}
