// Nexus IA — chat central (estilo ChatGPT/Claude): conversas salvas no banco, anexos,
// skills automáticas e ferramentas (imagem, voz, vídeo) dentro da conversa.
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  ArrowUp,
  AudioLines,
  BookOpenCheck,
  Bot,
  ExternalLink,
  Globe,
  Check,
  Copy,
  Film,
  ImageIcon,
  Loader2,
  Menu,
  MessageSquarePlus,
  Paperclip,
  Pin,
  PinOff,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Markdown } from "@/components/nexus/Markdown";
import { AgentDraftCard } from "@/components/nexus/AgentDraftCard";
import { agentsList } from "@/lib/nexus/agents.functions";
import { NexoMascot } from "@/components/nexus/NexoMascot";
import {
  chatDeleteConversation,
  chatGetConversation,
  chatListConversations,
  chatRenameConversation,
  chatSend,
  skillsList,
} from "@/lib/nexus/chat.functions";

type Tool = "chat" | "image" | "voice" | "video" | "web" | "agent";
type Attachment = { kind: "image" | "text"; name: string; data: string };
type Msg = {
  id: number | string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  attachments?: any[] | null;
  meta?: any;
  created_at?: string;
  pending?: boolean;
};

const TOOLS: { id: Tool; label: string; icon: typeof Sparkles; hint: string }[] = [
  { id: "chat", label: "Conversa", icon: Sparkles, hint: "Pergunte qualquer coisa à Nexus…" },
  {
    id: "image",
    label: "Imagem",
    icon: ImageIcon,
    hint: "Descreva a imagem que a Nexus deve criar…",
  },
  { id: "voice", label: "Voz", icon: AudioLines, hint: "Digite o texto que a Nexus vai narrar…" },
  {
    id: "video",
    label: "Vídeo",
    icon: Film,
    hint: "Descreva o vídeo curto que a Nexus deve criar…",
  },
  { id: "web", label: "Pesquisar", icon: Globe, hint: "O que a Nexus deve pesquisar na internet?" },
  {
    id: "agent",
    label: "Criar agente",
    icon: Bot,
    hint: "Descreva o agente: nicho, função e como deve atender…",
  },
];

const SUGGESTIONS = [
  {
    tool: "chat" as Tool,
    text: "Monte um fluxo n8n que responde clientes no WhatsApp usando a Nexus",
  },
  { tool: "chat" as Tool, text: "Escreva 3 legendas de Instagram para uma barbearia premium" },
  { tool: "image" as Tool, text: "Cadeira de barbeiro vintage em ambiente escuro com luz dourada" },
  {
    tool: "agent" as Tool,
    text: "Agente de atendimento para uma clínica de estética que agenda avaliações",
  },
];

const TEXT_EXT = /\.(txt|md|csv|json|js|jsx|ts|tsx|py|html|css|sql|xml|yml|yaml|log)$/i;

function readFile(file: File): Promise<Attachment> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    if (file.type.startsWith("image/")) {
      if (file.size > 4_000_000) return reject(new Error(`${file.name}: imagem acima de 4 MB`));
      r.onload = () => resolve({ kind: "image", name: file.name, data: String(r.result) });
      r.readAsDataURL(file);
    } else if (TEXT_EXT.test(file.name) || file.type.startsWith("text/")) {
      if (file.size > 400_000)
        return reject(new Error(`${file.name}: arquivo de texto acima de 400 KB`));
      r.onload = () => resolve({ kind: "text", name: file.name, data: String(r.result) });
      r.readAsText(file);
    } else
      reject(new Error(`${file.name}: formato não suportado (use imagem ou arquivo de texto)`));
    r.onerror = () => reject(new Error(`Falha ao ler ${file.name}`));
  });
}

export function NexusChatPanel({ embedded = false }: { embedded?: boolean }) {
  const qc = useQueryClient();
  const listConvs = useServerFn(chatListConversations);
  const getConv = useServerFn(chatGetConversation);
  const send = useServerFn(chatSend);
  const del = useServerFn(chatDeleteConversation);
  const rename = useServerFn(chatRenameConversation);
  const listSkills = useServerFn(skillsList);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [tool, setTool] = useState<Tool>("chat");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [forcedSkills, setForcedSkills] = useState<string[]>([]);
  const [showSkills, setShowSkills] = useState(false);
  const [sidebar, setSidebar] = useState(false);
  const [agentSlug, setAgentSlug] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return new URLSearchParams(window.location.search).get("agent");
  });
  const listAgents = useServerFn(agentsList);
  const agents = useQuery({ queryKey: ["nexus-agents"], queryFn: () => listAgents() });
  const enabledAgents = (((agents.data as any)?.rows ?? []) as any[]).filter((a) => a.enabled);
  const activeAgent = enabledAgents.find((a) => a.slug === agentSlug) ?? null;
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const convs = useQuery({ queryKey: ["nexus-convs"], queryFn: () => listConvs() });
  const skills = useQuery({ queryKey: ["nexus-skills"], queryFn: () => listSkills() });
  const chatSkills = useMemo(
    () =>
      (skills.data?.rows ?? []).filter(
        (s: any) => s.enabled && (s.applies_to ?? []).includes("chat"),
      ),
    [skills.data],
  );

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    getConv({ data: { id: activeId } })
      .then((rows: any) => !cancelled && setMessages(rows))
      .catch((e: any) => toast.error(e.message));
    return () => {
      cancelled = true;
    };
  }, [activeId, getConv]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 220)}px`;
  }, [input]);

  const sendM = useMutation({
    mutationFn: (payload: { message: string; tool: Tool; attachments: Attachment[] }) =>
      send({
        data: {
          conversationId: activeId,
          message: payload.message,
          tool: payload.tool,
          attachments: payload.attachments,
          skills: forcedSkills,
          autoSkills: true,
          agentSlug: activeId ? undefined : agentSlug,
        },
      }),
    onMutate: (payload) => {
      setMessages((m) => [
        ...m,
        {
          id: `tmp-${Date.now()}`,
          role: "user",
          content: payload.message,
          attachments: payload.attachments.map((a) => ({
            kind: a.kind,
            name: a.name,
            preview: a.kind === "image" ? a.data : a.data.slice(0, 200),
          })),
        },
        {
          id: "pending",
          role: "assistant",
          content: "",
          pending: true,
          meta: { tool: payload.tool },
        },
      ]);
    },
    onSuccess: (res: any) => {
      if (!activeId) setActiveId(res.conversationId);
      setMessages((m) => [...m.filter((x) => !x.pending), res.message]);
      qc.invalidateQueries({ queryKey: ["nexus-convs"] });
    },
    onError: (e: any) => {
      setMessages((m) => m.filter((x) => !x.pending));
      toast.error(e?.message ?? "Falha ao enviar");
    },
  });

  const submit = () => {
    const text = input.trim();
    if ((!text && !attachments.length) || sendM.isPending) return;
    sendM.mutate({ message: text, tool, attachments });
    setInput("");
    setAttachments([]);
  };

  const onFiles = async (files: FileList | null) => {
    if (!files) return;
    const next: Attachment[] = [];
    for (const f of Array.from(files).slice(0, 4 - attachments.length)) {
      try {
        next.push(await readFile(f));
      } catch (e: any) {
        toast.error(e.message);
      }
    }
    setAttachments((a) => [...a, ...next].slice(0, 4));
    if (fileRef.current) fileRef.current.value = "";
  };

  const newChat = () => {
    setActiveId(null);
    setMessages([]);
    setSidebar(false);
    setTimeout(() => taRef.current?.focus(), 50);
  };

  const conversations = (convs.data?.rows ?? []) as any[];
  const pending = sendM.isPending;
  const currentTool = TOOLS.find((t) => t.id === tool)!;

  const list = (
    <div className="flex h-full flex-col">
      <button
        onClick={newChat}
        className="flex items-center justify-center gap-2 rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-sm font-medium text-primary hover:bg-primary/15"
      >
        <MessageSquarePlus className="size-4" /> Nova conversa
      </button>
      <p className="nx-eyebrow mt-5 px-1">Falar com</p>
      <div className="mt-2 space-y-0.5">
        <button
          onClick={() => {
            setAgentSlug(null);
            newChat();
          }}
          className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${!agentSlug ? "bg-primary/10 text-primary" : "hover:bg-accent/10"}`}
        >
          <NexoMascot size={18} compact /> Nexus
        </button>
        {enabledAgents.slice(0, 12).map((a) => (
          <button
            key={a.slug}
            onClick={() => {
              setAgentSlug(a.slug);
              newChat();
            }}
            className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${agentSlug === a.slug ? "bg-primary/10 text-primary" : "hover:bg-accent/10"}`}
          >
            <Bot className="size-4 shrink-0" style={{ color: a.spec?.color ?? "#FFD23F" }} />
            <span className="truncate">{a.name}</span>
          </button>
        ))}
      </div>
      <p className="nx-eyebrow mt-5 px-1">Conversas</p>
      <div className="mt-2 min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1">
        {convs.data?.error ? (
          <p className="px-1 text-xs text-destructive">{convs.data.error}</p>
        ) : null}
        {conversations.map((c) => (
          <div
            key={c.id}
            className={`group flex items-center gap-1 rounded-md px-2 py-1.5 text-sm ${
              c.id === activeId ? "bg-primary/15 text-primary" : "hover:bg-accent/10"
            }`}
          >
            <button
              onClick={() => {
                setActiveId(c.id);
                setAgentSlug(c.agent_slug ?? null);
                setSidebar(false);
              }}
              className="min-w-0 flex-1 truncate text-left"
              title={c.title}
            >
              {c.pinned ? <Pin className="mr-1 inline size-3" /> : null}
              {c.agent_slug ? (
                <Bot className="mr-1 inline size-3 text-[var(--color-cyan)]" />
              ) : null}
              {c.title}
            </button>
            <button
              aria-label={c.pinned ? "Desafixar" : "Fixar"}
              onClick={async () => {
                await rename({ data: { id: c.id, title: c.title, pinned: !c.pinned } });
                qc.invalidateQueries({ queryKey: ["nexus-convs"] });
              }}
              className="text-muted-foreground opacity-60 hover:text-foreground sm:opacity-0 sm:group-hover:opacity-100"
            >
              {c.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
            </button>
            <button
              aria-label="Apagar conversa"
              onClick={async () => {
                if (!window.confirm("Apagar esta conversa?")) return;
                await del({ data: { id: c.id } });
                if (c.id === activeId) newChat();
                qc.invalidateQueries({ queryKey: ["nexus-convs"] });
              }}
              className="text-muted-foreground opacity-60 hover:text-destructive sm:opacity-0 sm:group-hover:opacity-100"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        ))}
        {!conversations.length && !convs.isLoading ? (
          <p className="px-1 text-xs text-muted-foreground">Nenhuma conversa ainda.</p>
        ) : null}
      </div>
    </div>
  );

  return (
    <div
      className={`relative grid min-h-0 grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)] ${
        embedded ? "h-[calc(100dvh-140px)] min-h-[520px]" : "h-full"
      }`}
    >
      <aside className="hidden min-h-0 nx-glass p-3 lg:block">{list}</aside>

      {sidebar ? (
        <div className="fixed inset-0 z-50 lg:hidden" onClick={() => setSidebar(false)}>
          <div className="absolute inset-0 bg-black/60" />
          <div
            className="absolute inset-y-0 left-0 w-[82%] max-w-[300px] border-r border-border bg-card p-3"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Conversas"
          >
            <div className="mb-3 flex justify-end">
              <button
                onClick={() => setSidebar(false)}
                aria-label="Fechar"
                className="text-muted-foreground"
              >
                <X className="size-4" />
              </button>
            </div>
            {list}
          </div>
        </div>
      ) : null}

      <section className="flex min-h-0 min-w-0 flex-col nx-glass">
        <header className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <button
              onClick={() => setSidebar(true)}
              aria-label="Conversas"
              className="grid size-9 place-items-center rounded-md border border-border lg:hidden"
            >
              <Menu className="size-4 text-primary" />
            </button>
            <NexoMascot size={30} compact state={pending ? "thinking" : "idle"} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                {conversations.find((c) => c.id === activeId)?.title ??
                  activeAgent?.name ??
                  "Nexus IA"}
              </p>
              <p className="truncate text-[11px] text-muted-foreground">
                {activeAgent
                  ? `agente · ${activeAgent.spec?.role ?? activeAgent.niche}`
                  : "rotação automática de provedores · skills ativas"}
              </p>
            </div>
          </div>
          <button
            onClick={newChat}
            aria-label="Nova conversa"
            className="grid size-9 place-items-center rounded-md border border-border hover:bg-accent/10"
          >
            <MessageSquarePlus className="size-4 text-primary" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6" aria-live="polite">
          {!messages.length && activeAgent ? (
            <div className="mx-auto flex max-w-xl flex-col items-center pt-10 text-center">
              <div
                className="grid size-16 place-items-center rounded-2xl"
                style={{ background: `${activeAgent.spec?.color ?? "#FFD23F"}22` }}
              >
                <Bot className="size-8" style={{ color: activeAgent.spec?.color ?? "#FFD23F" }} />
              </div>
              <h2 className="mt-3 font-display text-2xl font-semibold">{activeAgent.name}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{activeAgent.spec?.description}</p>
              <p className="mt-4 rounded-xl border border-border bg-background/40 px-4 py-3 text-sm italic">
                “{activeAgent.spec?.greeting}”
              </p>
            </div>
          ) : !messages.length ? (
            <div className="mx-auto flex max-w-xl flex-col items-center pt-6 text-center sm:pt-12">
              <NexoMascot size={120} />
              <h2 className="mt-3 font-display text-2xl font-semibold">
                Como posso <span className="nx-gold-text">ajudar</span>?
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Converse, anexe arquivos, gere imagens, voz e vídeo. As skills certas entram
                sozinhas.
              </p>
              <div className="mt-6 grid w-full gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s.text}
                    onClick={() => {
                      setTool(s.tool);
                      setInput(s.text);
                      taRef.current?.focus();
                    }}
                    className="rounded-lg border border-border bg-background/40 p-3 text-left text-xs text-foreground/85 hover:border-primary/40 hover:bg-primary/5"
                  >
                    {s.text}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-5">
              {messages.map((m) => (
                <MessageView
                  key={m.id}
                  m={m}
                  onTalk={(slug) => {
                    agents.refetch();
                    setAgentSlug(slug);
                    newChat();
                  }}
                />
              ))}
              <div ref={endRef} />
            </div>
          )}
        </div>

        {/* compositor */}
        <div className="border-t border-border p-2 sm:p-3">
          <div className="mx-auto max-w-3xl">
            <div className="mb-2 flex items-center gap-1 overflow-x-auto pb-0.5">
              {TOOLS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTool(t.id)}
                  aria-pressed={tool === t.id}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${
                    tool === t.id
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <t.icon className="size-3.5" /> {t.label}
                </button>
              ))}
              <div className="relative ml-auto">
                <button
                  onClick={() => setShowSkills((v) => !v)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${
                    forcedSkills.length
                      ? "border-[var(--color-cyan)] text-[var(--color-cyan)]"
                      : "border-border text-muted-foreground"
                  }`}
                  aria-expanded={showSkills}
                >
                  <BookOpenCheck className="size-3.5" />
                  {forcedSkills.length ? `${forcedSkills.length} skill(s)` : "Skills: auto"}
                </button>
                {showSkills ? (
                  <div className="absolute bottom-9 right-0 z-20 max-h-72 w-72 overflow-y-auto rounded-lg border border-border bg-card p-2 shadow-xl">
                    <p className="px-2 pb-1 text-[11px] text-muted-foreground">
                      Automático escolhe sozinho. Marque para forçar (até 3).
                    </p>
                    {chatSkills.map((s: any) => {
                      const on = forcedSkills.includes(s.slug);
                      return (
                        <button
                          key={s.slug}
                          onClick={() =>
                            setForcedSkills((f) =>
                              on ? f.filter((x) => x !== s.slug) : [...f, s.slug].slice(0, 3),
                            )
                          }
                          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-accent/10"
                        >
                          <span
                            className={`grid size-4 place-items-center rounded border ${on ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}
                          >
                            {on ? <Check className="size-3" /> : null}
                          </span>
                          <span className="truncate">{s.name}</span>
                        </button>
                      );
                    })}
                    {!chatSkills.length ? (
                      <p className="px-2 py-2 text-xs text-muted-foreground">
                        Nenhuma skill ativa.
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>

            {attachments.length ? (
              <div className="mb-2 flex flex-wrap gap-2">
                {attachments.map((a, i) => (
                  <span
                    key={i}
                    className="inline-flex max-w-[200px] items-center gap-1.5 rounded-md border border-border bg-background/50 px-2 py-1 text-xs"
                  >
                    {a.kind === "image" ? (
                      <img src={a.data} alt="" className="size-5 rounded object-cover" />
                    ) : (
                      <Paperclip className="size-3" />
                    )}
                    <span className="truncate">{a.name}</span>
                    <button
                      aria-label={`Remover ${a.name}`}
                      onClick={() => setAttachments((x) => x.filter((_, k) => k !== i))}
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}

            <div className="flex items-end gap-2 rounded-xl border border-border bg-background/60 p-2 focus-within:border-primary/50">
              <input
                ref={fileRef}
                type="file"
                multiple
                className="hidden"
                accept="image/*,.txt,.md,.csv,.json,.js,.jsx,.ts,.tsx,.py,.html,.css,.sql,.xml,.yml,.yaml,.log"
                onChange={(e) => onFiles(e.target.files)}
              />
              <button
                onClick={() => fileRef.current?.click()}
                aria-label="Anexar arquivo"
                className="grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent/10 hover:text-foreground"
              >
                <Paperclip className="size-4" />
              </button>
              <label htmlFor="nexus-input" className="sr-only">
                Mensagem
              </label>
              <textarea
                id="nexus-input"
                ref={taRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    submit();
                  }
                }}
                onPaste={(e) => {
                  if (e.clipboardData.files.length) {
                    e.preventDefault();
                    onFiles(e.clipboardData.files);
                  }
                }}
                placeholder={currentTool.hint}
                className="max-h-[220px] min-h-[36px] flex-1 resize-none bg-transparent px-1 py-2 text-base outline-none placeholder:text-muted-foreground/60 sm:text-sm"
              />
              <button
                onClick={submit}
                disabled={pending || (!input.trim() && !attachments.length)}
                aria-label="Enviar"
                className="grid size-9 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground disabled:opacity-40"
              >
                {pending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <ArrowUp className="size-4" strokeWidth={2.5} />
                )}
              </button>
            </div>
            <p className="mt-1.5 text-center text-[10px] text-muted-foreground">
              A Nexus usa modelos gratuitos em rotação e pode errar. Confira informações
              importantes.
              {embedded ? (
                <>
                  {" "}
                  <Link to="/nexus" className="text-primary hover:underline">
                    Abrir em tela cheia
                  </Link>
                </>
              ) : null}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

function MessageView({ m, onTalk }: { m: Msg; onTalk?: (slug: string) => void }) {
  const [copied, setCopied] = useState(false);
  if (m.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] space-y-2">
          {(m.attachments ?? []).length ? (
            <div className="flex flex-wrap justify-end gap-2">
              {(m.attachments ?? []).map((a: any, i: number) =>
                a.kind === "image" && a.preview ? (
                  <img
                    key={i}
                    src={a.preview}
                    alt={a.name}
                    className="max-h-40 rounded-lg border border-border object-cover"
                  />
                ) : (
                  <span
                    key={i}
                    className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground"
                  >
                    <Paperclip className="size-3" /> {a.name}
                  </span>
                ),
              )}
            </div>
          ) : null}
          {m.content ? (
            <div className="whitespace-pre-wrap rounded-2xl rounded-br-md bg-primary/15 px-4 py-2.5 text-sm text-foreground">
              {m.content}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  if (m.pending) {
    const label =
      m.meta?.tool === "agent"
        ? "pesquisando o nicho, montando e testando o agente (1–2 min)"
        : m.meta?.tool === "web"
          ? "pesquisando na internet"
          : m.meta?.tool === "image"
            ? "criando a imagem"
            : m.meta?.tool === "voice"
              ? "gravando o áudio"
              : m.meta?.tool === "video"
                ? "gerando o vídeo"
                : "pensando";
    return (
      <div className="flex items-center gap-3">
        <NexoMascot
          size={36}
          compact
          state={m.meta?.tool && m.meta.tool !== "chat" ? "working" : "thinking"}
        />
        <span className="text-sm text-muted-foreground">
          Nexo está {label}
          <span className="nx-dots" aria-hidden="true" />
        </span>
      </div>
    );
  }

  const meta = m.meta ?? {};
  return (
    <div className="flex gap-3">
      <div className="shrink-0 pt-0.5">
        <NexoMascot size={30} compact state={meta.ok === false ? "error" : "idle"} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="prose-nexus text-sm leading-relaxed">
          <Markdown>{m.content}</Markdown>
        </div>
        {(m.attachments ?? []).map((a: any, i: number) =>
          a.kind === "image" ? (
            <a key={i} href={a.url} target="_blank" rel="noreferrer" className="mt-2 block">
              <img
                src={a.url}
                alt="Imagem gerada pela Nexus"
                className="max-h-[420px] rounded-lg border border-border"
                loading="lazy"
              />
            </a>
          ) : a.kind === "audio" ? (
            <audio key={i} src={a.url} controls className="mt-2 w-full max-w-md" />
          ) : a.kind === "video" ? (
            <video
              key={i}
              src={a.url}
              controls
              className="mt-2 max-h-[420px] w-full rounded-lg border border-border"
            />
          ) : null,
        )}
        {meta.draft ? <AgentDraftCard draft={meta.draft} onTalk={onTalk} /> : null}
        {meta.sources?.length ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {meta.sources.map((src: any, i: number) => (
              <a
                key={src.url}
                href={src.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex max-w-[240px] items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground hover:border-primary/40 hover:text-foreground"
              >
                <span className="text-primary">[{i + 1}]</span>
                <span className="truncate">{src.title}</span>
                <ExternalLink className="size-2.5 shrink-0" />
              </a>
            ))}
          </div>
        ) : null}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-muted-foreground">
          {meta.providerName || meta.provider ? (
            <span className="font-mono">
              {meta.providerName ?? meta.provider}
              {meta.latencyMs ? ` · ${(meta.latencyMs / 1000).toFixed(1)}s` : ""}
              {meta.attempts > 1 ? ` · ${meta.attempts} tentativas` : ""}
            </span>
          ) : null}
          {(meta.skills ?? []).map((s: any) => (
            <span
              key={s.slug}
              className="rounded-full border border-[var(--color-cyan)]/40 px-1.5 text-[var(--color-cyan)]"
            >
              {s.name}
            </span>
          ))}
          {m.content ? (
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(m.content);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="inline-flex items-center gap-1 hover:text-foreground"
              aria-label="Copiar resposta"
            >
              {copied ? <Check className="size-3" /> : <Copy className="size-3" />}{" "}
              {copied ? "copiado" : "copiar"}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
