// Aba "API": todas as APIs da Nexus num lugar só, com exemplos prontos, teste na hora e chaves opcionais.
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { BookOpenCheck, Copy, KeyRound, Loader2, Play, PlugZap, Webhook } from "lucide-react";
import { API_CATALOG, API_GROUPS, API_SCOPES, SCOPE_LABEL, type ApiEndpoint, type ApiScope } from "@/lib/nexus/api/catalog";
import { apiKeyCreate, apiKeysList, apiKeyUpdate } from "@/lib/nexus/api.functions";
import { Panel } from "./ui-kit";

const origin = () => (typeof window !== "undefined" ? window.location.origin : "https://intelligent-ai-router.lovable.app");

function copy(text: string) {
  navigator.clipboard?.writeText(text).then(
    () => toast.success("Copiado"),
    () => toast.error("Não consegui copiar"),
  );
}

function examples(e: ApiEndpoint, key: string) {
  const url = `${origin()}${e.path}`;
  const auth = e.auth === "executor" ? "SUA_EXECUTOR_API_KEY" : key || "SEU_TOKEN";
  const body = e.body ? JSON.stringify(e.body, null, 2) : null;
  const curl =
    e.id === "stt"
      ? `curl -X POST "${url}" \\\n  -H "Authorization: Bearer ${auth}" \\\n  -F "file=@audio.mp3" -F "language=pt"`
      : `curl -X ${e.method} "${url}" \\\n  -H "Authorization: Bearer ${auth}"${body ? ` \\\n  -H "Content-Type: application/json" \\\n  -d '${body.replace(/'/g, "'\\''")}'` : ""}`;
  const js = `const r = await fetch("${url}", {
  method: "${e.method}",
  headers: { Authorization: "Bearer ${auth}"${body ? `, "Content-Type": "application/json"` : ""} },${body ? `\n  body: JSON.stringify(${body.replace(/\n/g, "\n  ")}),` : ""}
});
const data = await r.json();`;
  const n8n = `Nó "HTTP Request"
• Method: ${e.method}
• URL: ${url}
• Authentication: Generic → Header Auth
   Name: Authorization   Value: Bearer ${auth}
${body ? `• Send Body: JSON\n${body}` : ""}${e.async ? `\n\nResultado demorado: use "callback_url": "{{$execution.resumeUrl}}" e um nó "Wait" (On Webhook Call) logo depois.` : ""}`;
  return { curl, js, n8n };
}

export function ApiPanel() {
  const [group, setGroup] = useState<string>("Todas");
  const [sel, setSel] = useState<string>(API_CATALOG[0]!.id);
  const [key, setKey] = useState("");
  const e = API_CATALOG.find((x) => x.id === sel)!;
  const list = API_CATALOG.filter((x) => group === "Todas" || x.group === group);
  return (
    <div className="space-y-4">
      <Panel title="Como conectar" icon={PlugZap}>
        <ol className="list-decimal space-y-1 pl-4 text-xs text-muted-foreground">
          <li>
            Use o mesmo token de sempre (<code>NEXUS_GATEWAY_TOKEN</code>) no cabeçalho <code>Authorization: Bearer SEU_TOKEN</code>. Ele vale para todas as APIs abaixo (o Executor usa a própria chave).
          </li>
          <li>Escolha a função, copie o exemplo (curl, JavaScript ou n8n) e cole no seu sistema.</li>
          <li>
            Tarefa demorada (auditoria, projeto, filme) responde na hora com um <code>id</code>. Consulte em <code>GET /api/public/v1/jobs/&#123;id&#125;</code> ou mande <code>callback_url</code> e receba o resultado pronto.
          </li>
          <li>
            O retorno no callback vem com <code>X-Nexus-Signature: sha256=…</code> (HMAC do corpo com o seu token): confira para ter certeza de que veio da Nexus.
          </li>
          <li>
            Ferramentas que importam OpenAPI (Postman, Insomnia):{" "}
            <button onClick={() => copy(`${origin()}/api/public/v1/openapi`)} className="text-primary underline">
              {origin()}/api/public/v1/openapi
            </button>
          </li>
        </ol>
        <label className="mt-3 flex items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs">
          <KeyRound className="size-3.5 text-muted-foreground" />
          <input
            type="password"
            value={key}
            onChange={(ev) => setKey(ev.target.value.trim())}
            placeholder="Cole seu token aqui para os exemplos e o teste (fica só nesta tela)"
            className="w-full bg-transparent outline-none"
            autoComplete="off"
          />
        </label>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <Panel title={`Funções (${API_CATALOG.length})`} icon={BookOpenCheck}>
          <select value={group} onChange={(ev) => setGroup(ev.target.value)} className="mb-2 w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-xs">
            {["Todas", ...API_GROUPS].map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
          <ul className="max-h-[60vh] space-y-0.5 overflow-auto">
            {list.map((x) => (
              <li key={x.id}>
                <button
                  onClick={() => setSel(x.id)}
                  className={`w-full rounded-lg px-2 py-1.5 text-left text-xs ${sel === x.id ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-white/5"}`}
                >
                  <span className="mr-1 font-mono text-[10px]">{x.method}</span> {x.title}
                </button>
              </li>
            ))}
          </ul>
        </Panel>
        <EndpointDetail e={e} token={key} />
      </div>

      <KeysPanel />
    </div>
  );
}

function EndpointDetail({ e, token }: { e: ApiEndpoint; token: string }) {
  const [tab, setTab] = useState<"curl" | "js" | "n8n">("curl");
  const [body, setBody] = useState("");
  const [id, setId] = useState("");
  const [out, setOut] = useState<string | null>(null);
  const ex = useMemo(() => examples(e, token), [e, token]);
  const run = useMutation({
    mutationFn: async () => {
      if (!token) throw new Error("Cole o token no campo de cima.");
      const url = `${origin()}${e.path.replace("{id}", encodeURIComponent(id))}`;
      const r = await fetch(url, {
        method: e.method,
        headers: { Authorization: `Bearer ${token}`, ...(e.method === "POST" ? { "Content-Type": "application/json" } : {}) },
        body: e.method === "POST" ? body || JSON.stringify(e.body ?? {}) : undefined,
      });
      const ct = r.headers.get("content-type") ?? "";
      return `${r.status} ${r.statusText}\n\n${ct.includes("json") ? JSON.stringify(await r.json(), null, 2) : `(${ct || "sem conteúdo"})`}`;
    },
    onSuccess: setOut,
    onError: (err: any) => setOut(String(err?.message ?? err)),
  });
  return (
    <Panel title={e.title} icon={Webhook}>
      <p className="font-mono text-[11px]">
        <b>{e.method}</b> {e.path}
      </p>
      <p className="mt-1 text-[10.5px] text-muted-foreground">
        {e.auth === "executor" ? "Chave do Executor (EXECUTOR_API_KEY)" : "Token geral (o mesmo de sempre) ou chave de sistema"}
        {e.scope ? ` · função: ${SCOPE_LABEL[e.scope as ApiScope]}` : ""}
        {e.async ? " · demorada: responde com id" : ""}
      </p>
      <p className="mt-2 text-xs">{e.what}</p>
      {e.notes && <p className="mt-1 text-[11px] text-muted-foreground">{e.notes}</p>}
      <p className="mt-1 text-[11px]">
        <b>Retorno:</b> {e.returns}
      </p>
      <div className="mt-3 flex gap-1 text-[11px]">
        {(["curl", "js", "n8n"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`rounded px-2 py-1 ${tab === t ? "bg-primary/15 text-primary" : "text-muted-foreground"}`}>
            {t === "js" ? "JavaScript" : t}
          </button>
        ))}
        <button onClick={() => copy(ex[tab])} className="ml-auto inline-flex items-center gap-1 text-primary">
          <Copy className="size-3.5" /> Copiar
        </button>
      </div>
      <pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-black/40 p-2 text-[10.5px]">{ex[tab]}</pre>
      {e.auth !== "executor" && (
        <div className="mt-3 space-y-2">
          <p className="text-xs font-semibold">Testar agora</p>
          {e.path.includes("{id}") && (
            <input value={id} onChange={(ev) => setId(ev.target.value.trim())} placeholder="id" className="w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 font-mono text-xs outline-none" />
          )}
          {e.method === "POST" && e.id !== "stt" && (
            <textarea
              value={body}
              onChange={(ev) => setBody(ev.target.value)}
              rows={5}
              placeholder={e.body ? JSON.stringify(e.body, null, 2) : "{}"}
              className="w-full rounded-lg border border-white/10 bg-black/30 p-2 font-mono text-[10.5px] outline-none"
            />
          )}
          {e.id === "stt" ? (
            <p className="text-[11px] text-muted-foreground">Transcrição precisa de arquivo: teste pelo curl acima.</p>
          ) : (
            <button
              onClick={() => run.mutate()}
              disabled={run.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
            >
              {run.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />} Chamar
            </button>
          )}
          {out && <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-black/40 p-2 text-[10.5px]">{out}</pre>}
        </div>
      )}
    </Panel>
  );
}

function KeysPanel() {
  const qc = useQueryClient();
  const listFn = useServerFn(apiKeysList);
  const createFn = useServerFn(apiKeyCreate);
  const updateFn = useServerFn(apiKeyUpdate);
  const q = useQuery({ queryKey: ["api-keys"], queryFn: () => listFn() });
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<ApiScope[]>(["security"]);
  const [rate, setRate] = useState(60);
  const [created, setCreated] = useState<{ key: string; secret: string } | null>(null);
  const create = useMutation({
    mutationFn: () => createFn({ data: { name: name.trim(), scopes, ratePerMin: rate } }),
    onSuccess: (r) => {
      setCreated(r);
      setName("");
      qc.invalidateQueries({ queryKey: ["api-keys"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falhou"),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => updateFn({ data: { id, revoke: true } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["api-keys"] }),
  });
  return (
    <Panel title="Chaves por sistema (opcional)" icon={KeyRound}>
      <p className="text-[11px] text-muted-foreground">
        O token geral continua valendo para tudo. Crie uma chave por sistema só se quiser liberar um sistema para algumas funções, com limite por minuto e
        cancelamento separado. Vale para as APIs novas (segurança, projetos, desenvolvimento, 3D, filmes, transcrição, embeddings, biblioteca).
      </p>
      {q.data?.needsSql ? (
        <p className="mt-2 text-xs text-[var(--color-warning)]">Para usar chaves por sistema, rode uma vez o SQL do arquivo supabase-v22-api-keys.sql no Lovable.</p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome do sistema (ex.: CODFAX)" className="rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 outline-none" />
            {API_SCOPES.map((s) => (
              <label key={s} className="flex items-center gap-1">
                <input type="checkbox" checked={scopes.includes(s)} onChange={(e) => setScopes(e.target.checked ? [...scopes, s] : scopes.filter((x) => x !== s))} />
                {SCOPE_LABEL[s]}
              </label>
            ))}
            <label className="flex items-center gap-1">
              Limite/min
              <input type="number" min={1} max={2000} value={rate} onChange={(e) => setRate(Number(e.target.value) || 60)} className="w-16 rounded border border-white/10 bg-black/30 px-1" />
            </label>
            <button
              onClick={() => create.mutate()}
              disabled={create.isPending || !name.trim() || !scopes.length}
              className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground disabled:opacity-50"
            >
              Criar chave
            </button>
          </div>
          {created && (
            <div className="mt-2 rounded-lg border border-[var(--color-warning)]/40 p-2 text-[11px]">
              <p className="font-semibold">Copie agora: a chave não aparece de novo.</p>
              <p className="mt-1 break-all font-mono">
                Chave: {created.key}{" "}
                <button onClick={() => copy(created.key)} className="text-primary">copiar</button>
              </p>
              <p className="mt-1 break-all font-mono">
                Segredo para conferir a assinatura do callback: {created.secret}{" "}
                <button onClick={() => copy(created.secret)} className="text-primary">copiar</button>
              </p>
              <button onClick={() => setCreated(null)} className="mt-1 text-muted-foreground">Já copiei</button>
            </div>
          )}
          <ul className="mt-3 space-y-1">
            {(q.data?.keys ?? []).map((k: any) => (
              <li key={k.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-white/[0.07] p-2 text-[11px]">
                <b>{k.name}</b>
                <span className="font-mono text-muted-foreground">{k.prefix}…</span>
                <span className="text-muted-foreground">
                  {(k.scopes as ApiScope[]).map((s) => SCOPE_LABEL[s] ?? s).join(", ")} · {k.rate_per_min}/min · {k.uses} uso(s)
                  {k.last_used_at ? ` · último ${new Date(k.last_used_at).toLocaleString("pt-BR")}` : ""}
                </span>
                {k.revoked_at ? (
                  <span className="ml-auto text-destructive">cancelada</span>
                ) : (
                  <button onClick={() => revoke.mutate(k.id)} className="ml-auto text-destructive">Cancelar</button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}
