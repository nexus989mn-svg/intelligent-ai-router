// Nexus IA — painel de chat conversacional.
// Aditivo: usa o gateway existente via server fn `nexusChat`.
// Histórico no localStorage (sem novas tabelas).
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { nexusChat } from "@/lib/nexus/chat.functions";
import {
  Send, Plus, Trash2, MessageSquare, Sparkles, Copy, RefreshCw, Search, X,
  LayoutGrid, Code2, FileText, Languages, Lightbulb, BookOpen, Sigma,
  Workflow, ShieldCheck, Brain, ChevronDown, ChevronUp,
} from "lucide-react";
import { toast } from "sonner";
import { Markdown } from "@/components/nexus/Markdown";

type Msg = { role: "user" | "assistant" | "system"; content: string; at: number };
type Conv = { id: string; title: string; messages: Msg[]; createdAt: number; updatedAt: number; pinned?: boolean };

const STORAGE_KEY = "nexus.ia.conversations.v1";
const SYSTEM_PROMPT =
  "Você é Nexus IA, assistente conversacional inteligente. Responda em português do Brasil, de forma clara, objetiva e bem formatada com Markdown quando útil.";

function loadConvs(): Conv[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

function saveConvs(list: Conv[]) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch { /* ignore */ }
}

function newConv(): Conv {
  const id = `c_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const now = Date.now();
  return { id, title: "Nova conversa", messages: [], createdAt: now, updatedAt: now };
}

export function NexusChatPanel() {
  const [convs, setConvs] = useState<Conv[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [query, setQuery] = useState("");
  const scrollerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const chatFn = useServerFn(nexusChat);

  // Bootstrap idempotente.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const loaded = loadConvs();
    if (loaded.length === 0) {
      const c = newConv();
      setConvs([c]); setActiveId(c.id); saveConvs([c]);
    } else {
      setConvs(loaded);
      setActiveId(loaded[0].id);
    }
  }, []);

  const active = useMemo(() => convs.find((c) => c.id === activeId) ?? null, [convs, activeId]);

  useEffect(() => {
    if (scrollerRef.current) {
      scrollerRef.current.scrollTop = scrollerRef.current.scrollHeight;
    }
  }, [active?.messages.length, sending]);

  useEffect(() => { inputRef.current?.focus(); }, [activeId]);

  function updateConv(id: string, patch: (c: Conv) => Conv) {
    setConvs((prev) => {
      const next = prev.map((c) => (c.id === id ? patch(c) : c));
      saveConvs(next);
      return next;
    });
  }

  function createConv() {
    const c = newConv();
    setConvs((prev) => { const next = [c, ...prev]; saveConvs(next); return next; });
    setActiveId(c.id);
    setDrawerOpen(false);
  }

  function deleteConv(id: string) {
    setConvs((prev) => {
      const next = prev.filter((c) => c.id !== id);
      saveConvs(next);
      if (activeId === id) setActiveId(next[0]?.id ?? null);
      if (next.length === 0) {
        const c = newConv();
        saveConvs([c]);
        setActiveId(c.id);
        return [c];
      }
      return next;
    });
  }

  function renameConv(id: string, title: string) {
    updateConv(id, (c) => ({ ...c, title: title.trim() || "Sem título", updatedAt: Date.now() }));
  }

  async function send(text: string) {
    if (!active || !text.trim() || sending) return;
    const userMsg: Msg = { role: "user", content: text.trim(), at: Date.now() };
    const isFirst = active.messages.length === 0;
    updateConv(active.id, (c) => ({
      ...c,
      title: isFirst ? text.trim().slice(0, 48) : c.title,
      messages: [...c.messages, userMsg],
      updatedAt: Date.now(),
    }));
    setInput("");
    setSending(true);
    try {
      const payload: { role: "system" | "user" | "assistant"; content: string }[] = [
        { role: "system", content: SYSTEM_PROMPT },
        ...active.messages.map((m) => ({ role: m.role, content: m.content })),
        { role: userMsg.role, content: userMsg.content },
      ];
      const r: any = await chatFn({ data: { messages: payload } });
      if (!r?.ok) throw new Error(r?.error ?? "Falha no gateway");
      const aMsg: Msg = { role: "assistant", content: r.text, at: Date.now() };
      updateConv(active.id, (c) => ({ ...c, messages: [...c.messages, aMsg], updatedAt: Date.now() }));
    } catch (e: any) {
      toast.error(e.message ?? "Erro ao gerar resposta");
    } finally {
      setSending(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }

  async function regenerateLast() {
    if (!active || sending) return;
    const msgs = [...active.messages];
    // Remove última resposta do assistente (se houver) e reenvia a última pergunta.
    while (msgs.length && msgs[msgs.length - 1].role === "assistant") msgs.pop();
    const lastUser = [...msgs].reverse().find((m) => m.role === "user");
    if (!lastUser) return;
    updateConv(active.id, (c) => ({ ...c, messages: msgs, updatedAt: Date.now() }));
    setTimeout(() => send(lastUser.content), 0);
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...convs].sort((a, b) => {
      if (!!b.pinned !== !!a.pinned) return Number(b.pinned) - Number(a.pinned);
      return b.updatedAt - a.updatedAt;
    });
    if (!q) return sorted;
    return sorted.filter(
      (c) => c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q)),
    );
  }, [convs, query]);

  const [capsOpen, setCapsOpen] = useState(false);
  const [capsCategory, setCapsCategory] = useState<string>("Todas");

  function useCapability(prompt: string) {
    setInput(prompt);
    setCapsOpen(false);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  return (
    <div className="flex h-[calc(100dvh-160px)] min-h-[480px] flex-col">
      <div className="flex items-center justify-between gap-2 pb-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-1.5 text-xs"
          >
            <MessageSquare className="size-[14px] text-primary opacity-90" strokeWidth={1.75} />
            Conversas
          </button>
          <button
            onClick={() => setCapsOpen((v) => !v)}
            className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-1.5 text-xs"
            aria-expanded={capsOpen}
          >
            <LayoutGrid className="size-[14px] text-primary opacity-90" strokeWidth={1.75} />
            Capacidades
            {capsOpen
              ? <ChevronUp className="size-[12px] opacity-70" strokeWidth={1.75} />
              : <ChevronDown className="size-[12px] opacity-70" strokeWidth={1.75} />}
          </button>
        </div>
        <button
          onClick={createConv}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
        >
          <Plus className="size-[14px]" strokeWidth={2.25} />
          Nova
        </button>
      </div>

      {capsOpen && (
        <CapabilitiesPanel
          activeCategory={capsCategory}
          onCategory={setCapsCategory}
          onUse={useCapability}
        />
      )}


      <div ref={scrollerRef} className="nx-card flex-1 overflow-y-auto p-3">
        {!active || active.messages.length === 0 ? (
          <div className="grid h-full place-items-center text-center">
            <div>
              <div className="mx-auto mb-3 grid size-12 place-items-center rounded-full border border-primary/30 bg-primary/10">
                <Sparkles className="size-[22px] text-primary" strokeWidth={1.75} />
              </div>
              <p className="font-display text-base font-semibold">Nexus IA</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Pergunte qualquer coisa. O melhor provedor é escolhido automaticamente.
              </p>
              <div className="mt-4 grid gap-2 text-left">
                {[
                  "Explique o que é a Nexus IA em 3 frases.",
                  "Gere um e-mail de proposta comercial em pt-BR.",
                  "Resuma os principais conceitos de RAG.",
                ].map((q) => (
                  <button
                    key={q}
                    onClick={() => send(q)}
                    className="rounded-md border border-border px-3 py-2 text-xs hover:bg-accent/10"
                  >{q}</button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {active.messages.map((m, i) => <Bubble key={i} msg={m} />)}
            {sending && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="inline-flex size-2 animate-pulse rounded-full bg-primary" />
                Pensando…
              </div>
            )}
            {active.messages.some((m) => m.role === "assistant") && !sending && (
              <button
                onClick={regenerateLast}
                className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-[11px] text-muted-foreground hover:text-foreground"
              >
                <RefreshCw className="size-[12px]" strokeWidth={1.75} />
                Regenerar
              </button>
            )}
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => { e.preventDefault(); send(input); }}
        className="mt-3 flex items-end gap-2 rounded-md border border-border bg-card p-2"
      >
        <textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); }
          }}
          rows={1}
          placeholder="Pergunte à Nexus IA…"
          className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="grid size-9 place-items-center rounded-md bg-primary text-primary-foreground disabled:opacity-40"
          aria-label="Enviar"
        >
          <Send className="size-[16px]" strokeWidth={2} />
        </button>
      </form>

      {drawerOpen && (
        <div className="fixed inset-0 z-50" onClick={() => setDrawerOpen(false)}>
          <div className="absolute inset-0 bg-black/60" />
          <aside
            className="absolute inset-y-0 right-0 flex w-[85%] max-w-[340px] flex-col border-l border-border bg-card p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="font-display text-sm font-semibold">Conversas</p>
              <button onClick={() => setDrawerOpen(false)} aria-label="Fechar">
                <X className="size-[16px]" strokeWidth={1.75} />
              </button>
            </div>
            <div className="relative mt-3">
              <Search className="pointer-events-none absolute left-2 top-1/2 size-[14px] -translate-y-1/2 text-muted-foreground" strokeWidth={1.75} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar…"
                className="w-full rounded-md border border-border bg-background py-1.5 pl-7 pr-2 text-xs outline-none"
              />
            </div>
            <button
              onClick={createConv}
              className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-md bg-primary py-1.5 text-xs font-semibold text-primary-foreground"
            >
              <Plus className="size-[14px]" strokeWidth={2.25} />
              Nova conversa
            </button>
            <div className="mt-3 flex-1 overflow-y-auto">
              {filtered.map((c) => (
                <div
                  key={c.id}
                  className={`group mb-1 flex items-center gap-2 rounded-md px-2 py-2 text-xs ${
                    c.id === activeId ? "bg-primary/15 text-primary" : "hover:bg-accent/10"
                  }`}
                >
                  <button
                    onClick={() => { setActiveId(c.id); setDrawerOpen(false); }}
                    className="flex-1 truncate text-left"
                  >{c.title}</button>
                  <button
                    onClick={() => {
                      const t = prompt("Renomear conversa", c.title);
                      if (t != null) renameConv(c.id, t);
                    }}
                    className="opacity-60 hover:opacity-100"
                    aria-label="Renomear"
                  >
                    <MessageSquare className="size-[12px]" strokeWidth={1.75} />
                  </button>
                  <button
                    onClick={() => deleteConv(c.id)}
                    className="opacity-60 hover:opacity-100"
                    aria-label="Excluir"
                  >
                    <Trash2 className="size-[12px]" strokeWidth={1.75} />
                  </button>
                </div>
              ))}
              {filtered.length === 0 && (
                <p className="mt-4 text-center text-[11px] text-muted-foreground">Nenhuma conversa encontrada.</p>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

function Bubble({ msg }: { msg: Msg }) {
  const isUser = msg.role === "user";
  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`group relative max-w-[88%] break-words rounded-lg px-3 py-2 text-sm ${
          isUser
            ? "whitespace-pre-wrap bg-primary text-primary-foreground"
            : "border border-border bg-background"
        }`}
      >
        {isUser ? msg.content : <Markdown>{msg.content}</Markdown>}
        {!isUser && (
          <button
            onClick={() => {
              navigator.clipboard.writeText(msg.content).then(
                () => toast.success("Copiado"),
                () => toast.error("Falha ao copiar"),
              );
            }}
            className="absolute -bottom-2 -right-2 hidden rounded-md border border-border bg-card p-1 group-hover:block"
            aria-label="Copiar"
          >
            <Copy className="size-[12px]" strokeWidth={1.75} />
          </button>
        )}
      </div>
    </div>
  );
}
