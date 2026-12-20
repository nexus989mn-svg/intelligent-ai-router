// Nexus IA — o app principal (estilo ChatGPT): conversa em tela cheia, barra lateral com
// conversas, agentes e o menu Funções. Ferramentas no "+" do campo de mensagem.
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  ArrowUp,
  AudioLines,
  BookOpenCheck,
  Bot,
  Check,
  Copy,
  ExternalLink,
  Film,
  Globe,
  ImageIcon,
  LayoutGrid,
  Loader2,
  LogOut,
  Menu,
  MoreHorizontal,
  Paperclip,
  PenLine,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  SquarePen,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
  Zap,
  Hammer,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Markdown } from "@/components/nexus/Markdown";
import { NexoMascot } from "@/components/nexus/NexoMascot";
import { ProjectLive, ProjectPlanActions } from "@/components/nexus/ProjectChat";
import { AgentDraftCard } from "@/components/nexus/AgentDraftCard";
import { NexusBackdrop, useFxEnabled } from "@/components/nexus/NexusBackdrop";
import { FUNCTIONS, FUNCTION_GROUPS } from "@/components/nexus/functions-nav";
import {
  chatDeleteConversation,
  chatCreateConversation,
  chatFailPending,
  chatGetProgress,
  chatGetConversation,
  chatListConversations,
  chatRenameConversation,
  chatSavePuter,
  chatSend,
  skillsList,
} from "@/lib/nexus/chat.functions";
import { askClaudeOnPuter, connectPuter, disconnectPuter, puterOn } from "@/lib/nexus/puter-client";
import { chatFeedback } from "@/lib/nexus/knowledge.functions";
import { agentsList } from "@/lib/nexus/agents.functions";
import { buildAssetsPrepare } from "@/lib/nexus/build.functions";
import { publicGetStatus } from "@/lib/nexus/public.functions";
import { useOmniAutoWake } from "./use-omni-autowake";

type Tool = "chat" | "image" | "voice" | "video" | "web" | "agent" | "project";
type Attachment = { kind: "image" | "text"; name: string; data: string; mode?: "site" | "ref"; path?: string; preview?: string };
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
  { id: "project", label: "Criar site ou sistema", icon: Hammer, hint: "Descreva o site ou sistema; anexe fotos (usar no site ou referência)…" },
  { id: "image", label: "Criar imagem", icon: ImageIcon, hint: "Descreva a imagem…" },
  { id: "video", label: "Criar vídeo", icon: Film, hint: "Descreva o vídeo curto…" },
  { id: "voice", label: "Narrar em voz", icon: AudioLines, hint: "Texto que a Nexus vai narrar…" },
  { id: "web", label: "Pesquisar na web", icon: Globe, hint: "O que pesquisar na internet?" },
  { id: "agent", label: "Criar agente", icon: Bot, hint: "Nicho, função e como deve atender…" },
];

const SUGGESTIONS: { tool: Tool; text: string; icon: typeof Sparkles }[] = [
  {
    tool: "chat",
    text: "Monte um fluxo n8n que responde clientes no WhatsApp usando a Nexus",
    icon: Zap,
  },
  {
    tool: "chat",
    text: "Escreva 3 legendas de Instagram para uma barbearia premium",
    icon: PenLine,
  },
  {
    tool: "image",
    text: "Cadeira de barbeiro vintage em ambiente escuro com luz dourada",
    icon: ImageIcon,
  },
  {
    tool: "agent",
    text: "Agente de atendimento para uma clínica de estética que agenda avaliações",
    icon: Bot,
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

export function NexusChatPanel() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const listConvs = useServerFn(chatListConversations);
  const getConv = useServerFn(chatGetConversation);
  const send = useServerFn(chatSend);
  const createConversation = useServerFn(chatCreateConversation);
  const failPending = useServerFn(chatFailPending);
  const getProgress = useServerFn(chatGetProgress);
  const prepareBuildAssets = useServerFn(buildAssetsPrepare);
  const savePuter = useServerFn(chatSavePuter);
  const del = useServerFn(chatDeleteConversation);
  const rename = useServerFn(chatRenameConversation);
  const listSkills = useServerFn(skillsList);
  const listAgents = useServerFn(agentsList);
  const getStatus = useServerFn(publicGetStatus);
  // OmniRoute acorda sozinho ao abrir o chat e a cada 5 min (use-omni-autowake).
  useOmniAutoWake();

  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [hasInput, setHasInput] = useState(false);
  const [tool, setTool] = useState<Tool>("chat");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [forcedSkills, setForcedSkills] = useState<string[]>([]);
  const [plusOpen, setPlusOpen] = useState(false);
  const [skillsOpen, setSkillsOpen] = useState(false);
  // Claude no Puter: usado primeiro quando o pedido ativa uma skill
  const [puter, setPuter] = useState(false);
  useEffect(() => setPuter(puterOn()), []);
  // Modo Turbo: lembra a escolha neste aparelho
  const [turbo, setTurbo] = useState(false);
  useEffect(() => {
    try {
      setTurbo(localStorage.getItem("nexus-turbo") === "1");
    } catch {
      /* sem armazenamento */
    }
  }, []);
  const toggleTurbo = () =>
    setTurbo((v) => {
      try {
        localStorage.setItem("nexus-turbo", v ? "0" : "1");
      } catch {
        /* sem armazenamento */
      }
      return !v;
    });
  const [sidebar, setSidebar] = useState(false);
  const [functionsOpen, setFunctionsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [fx, setFx] = useFxEnabled();
  const [agentSlug, setAgentSlug] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return new URLSearchParams(window.location.search).get("agent");
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const sendingConversationRef = useRef<string | null>(null);

  const convs = useQuery({ queryKey: ["nexus-convs"], queryFn: () => listConvs() });
  const skills = useQuery({ queryKey: ["nexus-skills"], queryFn: () => listSkills() });
  const agents = useQuery({ queryKey: ["nexus-agents"], queryFn: () => listAgents() });
  const status = useQuery({
    queryKey: ["public-status"],
    queryFn: () => getStatus(),
    refetchInterval: 15_000,
  });

  const chatSkills = useMemo(
    () =>
      ((skills.data as any)?.rows ?? []).filter(
        (s: any) => s.enabled && (s.applies_to ?? []).includes("chat"),
      ),
    [skills.data],
  );
  const enabledAgents = (((agents.data as any)?.rows ?? []) as any[]).filter((a) => a.enabled);
  const activeAgent = enabledAgents.find((a) => a.slug === agentSlug) ?? null;
  const conversations = (((convs.data as any)?.rows ?? []) as any[]).filter(
    (c) => !search.trim() || String(c.title).toLowerCase().includes(search.trim().toLowerCase()),
  );

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    if (sendingConversationRef.current === activeId) return;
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

  const sendM = useMutation({
    mutationFn: async (p: {
      message: string;
      tool: Tool;
      attachments: Attachment[];
      conversationId: string | null;
      regenerate?: boolean;
    }) => {
      let conversationId = p.conversationId;
      if (!conversationId) {
        const created = await createConversation({ data: { title: p.message || p.attachments[0]?.name || "Nova conversa", agentSlug } });
        conversationId = created.id;
        setActiveId(conversationId);
      }
      sendingConversationRef.current = conversationId;
      const res: any = await send({
        data: {
          conversationId,
          message: p.message,
          tool: p.tool,
          attachments: p.attachments,
          skills: forcedSkills,
          autoSkills: true,
          agentSlug: p.conversationId ? undefined : agentSlug,
          regenerate: p.regenerate ?? false,
          puter,
          turbo,
        },
      });
      if (!res?.puter) return res;
      // pedido com skill: Claude no Puter primeiro; se falhar, a Nexus responde pelos provedores dela
      try {
        const r = await askClaudeOnPuter(res.puter.messages);
        return await savePuter({
          data: {
            conversationId: res.conversationId,
            content: r.text,
            model: r.model,
            latencyMs: r.latencyMs,
            skills: res.puter.skills,
            sources: res.puter.sources,
            agent: res.puter.agent,
          },
        });
      } catch (e: any) {
        toast.message(`Claude no Puter indisponível (${String(e?.message ?? e).slice(0, 80)}). Respondendo pela Nexus.`);
        return await send({
          data: {
            conversationId: res.conversationId,
            message: "",
            tool: p.tool,
            attachments: [],
            skills: forcedSkills,
            autoSkills: true,
            regenerate: true,
            puter: false,
            turbo,
          },
        });
      }
    },
    onMutate: (p) => {
      setMessages((m) => {
        let base = m;
        if (p.regenerate) {
          const lastUser = [...m].reverse().findIndex((x) => x.role === "user");
          base = lastUser >= 0 ? m.slice(0, m.length - lastUser) : m;
        } else {
          base = [
            ...m,
            {
              id: `tmp-${Date.now()}`,
              role: "user",
              content: p.message,
              attachments: p.attachments.map((a) => ({
                kind: a.kind,
                name: a.name,
                preview: a.kind === "image" ? (a.preview || a.data) : a.data.slice(0, 200),
              })),
            },
          ];
        }
        return [
          ...base,
          { id: "pending", role: "assistant", content: "", pending: true, meta: { tool: p.tool } },
        ];
      });
    },
    onSuccess: (res: any) => {
      sendingConversationRef.current = null;
      if (!activeId) setActiveId(res.conversationId);
      setMessages((m) => [...m.filter((x) => !x.pending && x.id !== res.message?.id), res.message]);
      qc.invalidateQueries({ queryKey: ["nexus-convs"] });
    },
    onError: (e: any) => {
      const failedConversationId = sendingConversationRef.current;
      sendingConversationRef.current = null;
      if (failedConversationId) void failPending({ data: { conversationId: failedConversationId, reason: String(e?.message ?? "falha na solicitação").slice(0, 200) } }).catch(() => {});
      setMessages((m) => m.filter((x) => !x.pending && !x.meta?.pending));
      toast.error(e?.message ?? "Falha ao enviar");
    },
  });

  const liveMessages = useQuery({
    queryKey: ["nexus-live-chat", activeId],
    queryFn: () => getProgress({ data: { conversationId: activeId! } }),
    enabled: Boolean(activeId && sendM.isPending),
    refetchInterval: sendM.isPending ? 800 : false,
  });
  useEffect(() => {
    if (sendM.isPending && liveMessages.data) setMessages((rows) => [...rows.filter((row) => !row.pending && row.id !== liveMessages.data?.id), liveMessages.data as Msg]);
  }, [sendM.isPending, liveMessages.data]);

  const submit = () => {
    const text = taRef.current?.value.trim() ?? "";
    if ((!text && !attachments.length) || sendM.isPending) return;
    sendM.mutate({ message: text, tool: tool === "chat" && lastIsProject ? "project" : tool, conversationId: activeId, attachments: attachments.map(({ preview: _preview, ...a }) => a) });
    if (taRef.current) {
      taRef.current.value = "";
      taRef.current.style.height = "40px";
    }
    setHasInput(false);
    setAttachments([]);
    if (tool === "agent") setTool("chat");
  };

  const regenerate = () => {
    if (!activeId || sendM.isPending) return;
    sendM.mutate({ message: "", tool: "chat", conversationId: activeId, attachments: [], regenerate: true });
  };

  const onFiles = async (files: FileList | null) => {
    if (!files) return;
    const projectMode = tool === "project" || lastIsProject;
    const room = (projectMode ? 10 : 4) - attachments.length;
    const selected = Array.from(files).slice(0, Math.max(0, room));
    if (!selected.length && files.length) {
      toast.error(`Limite de ${projectMode ? 10 : 4} arquivos por mensagem`);
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    const next: Attachment[] = [];
    if (projectMode) {
      const images = selected.filter((f) => f.type.startsWith("image/"));
      const others = selected.filter((f) => !f.type.startsWith("image/"));
      try {
        const localImages = await Promise.all(images.map(async (file) => {
          if (file.size > 12_000_000) throw new Error(`${file.name}: imagem acima de 12 MB`);
          return { file, preview: URL.createObjectURL(file) };
        }));
        if (localImages.length) {
          const names = localImages.map(({ file }) => file.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "-").slice(-80));
          const prepared = await prepareBuildAssets({ data: { names } });
          for (const [i, entry] of localImages.entries()) {
            const form = new FormData();
            form.append("cacheControl", "3600");
            form.append("", entry.file);
            const up = await fetch(prepared.files[i].uploadUrl, { method: "PUT", body: form, headers: { "x-upsert": "true" } });
            if (!up.ok) throw new Error(`envio de ${entry.file.name} falhou (${up.status})`);
            next.push({ kind: "image", name: prepared.files[i].name, data: "", mode: "site", path: prepared.files[i].path, preview: entry.preview });
          }
        }
      } catch (e: any) {
        toast.error(e?.message ?? "Não consegui enviar as fotos do projeto");
      }
      for (const f of others) {
        try { next.push(await readFile(f)); } catch (e: any) { toast.error(e.message); }
      }
    } else for (const f of selected) {
      try {
        next.push(await readFile(f));
      } catch (e: any) {
        toast.error(e.message);
      }
    }
    setAttachments((a) => [...a, ...next.map((x) => (x.kind === "image" ? { ...x, mode: x.mode ?? ("site" as const) } : x))].slice(0, projectMode ? 10 : 4));
    if (fileRef.current) fileRef.current.value = "";
  };

  const newChat = (agent: string | null = agentSlug) => {
    setAgentSlug(agent);
    setActiveId(null);
    setMessages([]);
    setSidebar(false);
    setTimeout(() => taRef.current?.focus(), 50);
  };

  const pending = sendM.isPending;
  const lastIsProject = [...messages].reverse().find((m) => m.role === "assistant" && !m.pending && !m.meta?.pending)?.meta?.tool === "project";
  const currentTool = TOOLS.find((t) => t.id === tool);
  const lastAssistantId = [...messages]
    .reverse()
    .find((m) => m.role === "assistant" && !m.pending && !m.meta?.pending)?.id;
  const st: any = status.data;

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <NexoMascot size={30} compact />
          <span className="font-display text-base font-semibold">
            Nexus <span className="text-primary">IA</span>
          </span>
        </div>
        <button
          onClick={() => setSidebar(false)}
          className="grid size-8 place-items-center rounded-md text-muted-foreground lg:hidden"
          aria-label="Fechar menu"
        >
          <X className="size-4" />
        </button>
      </div>

      <button
        onClick={() => newChat(null)}
        className="mt-4 flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-white/[0.06]"
      >
        <SquarePen className="size-4 text-primary" /> Nova conversa
      </button>
      <label className="mt-1 flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground focus-within:bg-white/[0.06]">
        <Search className="size-4" />
        <span className="sr-only">Buscar conversas</span>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar conversas"
          className="w-full bg-transparent outline-none placeholder:text-muted-foreground"
        />
      </label>
      <button
        onClick={() => {
          setFunctionsOpen(true);
          setSidebar(false);
        }}
        className="mt-1 flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-white/[0.06]"
      >
        <LayoutGrid className="size-4 text-primary" /> Funções
      </button>

      {enabledAgents.length ? (
        <>
          <p className="nx-eyebrow mt-5 px-2.5">Agentes</p>
          <div className="mt-1.5 space-y-0.5">
            {enabledAgents.slice(0, 8).map((a) => (
              <button
                key={a.slug}
                onClick={() => newChat(a.slug)}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm ${agentSlug === a.slug && !activeId ? "bg-primary/10 text-primary" : "hover:bg-white/[0.06]"}`}
              >
                <Bot className="size-4 shrink-0" style={{ color: a.spec?.color ?? "#FFD23F" }} />
                <span className="truncate">{a.name}</span>
              </button>
            ))}
          </div>
        </>
      ) : null}

      <p className="nx-eyebrow mt-5 px-2.5">Conversas</p>
      <div className="mt-1.5 min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1">
        {(convs.data as any)?.error ? (
          <p className="px-2.5 text-xs text-destructive">{(convs.data as any).error}</p>
        ) : null}
        {conversations.map((c) => (
          <ConversationRow
            key={c.id}
            c={c}
            active={c.id === activeId}
            onOpen={() => {
              setActiveId(c.id);
              setAgentSlug(c.agent_slug ?? null);
              setSidebar(false);
            }}
            onPin={async () => {
              await rename({ data: { id: c.id, title: c.title, pinned: !c.pinned } });
              qc.invalidateQueries({ queryKey: ["nexus-convs"] });
            }}
            onRename={async () => {
              const t = window.prompt("Novo nome da conversa", c.title);
              if (!t?.trim()) return;
              await rename({ data: { id: c.id, title: t.trim().slice(0, 120) } });
              qc.invalidateQueries({ queryKey: ["nexus-convs"] });
            }}
            onDelete={async () => {
              if (!window.confirm("Apagar esta conversa?")) return;
              await del({ data: { id: c.id } });
              if (c.id === activeId) newChat(null);
              qc.invalidateQueries({ queryKey: ["nexus-convs"] });
            }}
          />
        ))}
        {!conversations.length && !convs.isLoading ? (
          <p className="px-2.5 text-xs text-muted-foreground">
            {search ? "Nada encontrado." : "Nenhuma conversa ainda."}
          </p>
        ) : null}
      </div>

      <div className="mt-3 border-t border-white/10 pt-3">
        <div className="flex items-center gap-2 px-2.5 text-[11px] text-muted-foreground">
          <span
            className={`size-2 rounded-full ${st?.online ? "bg-[oklch(0.74_0.17_150)]" : st ? "bg-destructive" : "bg-muted-foreground"}`}
          />
          <span className="truncate">
            {st
              ? st.online
                ? `${st.currentProvider ?? "—"} · ${st.activeCount}/${st.totalProviders} online`
                : "Sem provedores ativos"
              : "Verificando…"}
          </span>
        </div>
        <div className="mt-2 flex items-center justify-between gap-1">
          <button
            onClick={() => setFx(!fx)}
            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-white/[0.06] hover:text-foreground"
            aria-pressed={fx}
          >
            <Sparkles className="size-3.5" /> Efeitos 3D: {fx ? "ligados" : "desligados"}
          </button>
          <button
            onClick={async () => {
              await supabase.auth.signOut();
              navigate({ to: "/auth" });
            }}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-white/[0.06] hover:text-foreground"
          >
            <LogOut className="size-3.5" /> Sair
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="relative flex h-dvh overflow-hidden">
      <NexusBackdrop
        pulseKey={st?.totalRequests}
        intensity={messages.length ? 0.55 : 0.95}
        shade={messages.length ? 0.65 : 0.35}
        offsetY={messages.length ? 0 : -0.05}
      />

      {/* barra lateral (computador) */}
      <aside className="relative z-10 hidden w-[272px] shrink-0 border-r border-white/[0.07] bg-[oklch(0.12_0.005_250/0.72)] p-3 backdrop-blur-xl lg:block">
        {sidebarContent}
      </aside>

      {/* gaveta (celular) */}
      {sidebar ? (
        <div className="fixed inset-0 z-50 lg:hidden" onClick={() => setSidebar(false)}>
          <div className="absolute inset-0 bg-black/60" />
          <aside
            className="absolute inset-y-0 left-0 w-[84%] max-w-[300px] border-r border-white/10 bg-[oklch(0.13_0.005_250)] p-3"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Menu"
          >
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      <main className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* topo */}
        <header className="flex items-center justify-between gap-2 px-3 py-2.5 lg:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button
              onClick={() => setSidebar(true)}
              aria-label="Abrir menu"
              className="grid size-9 place-items-center rounded-lg hover:bg-white/[0.06] lg:hidden"
            >
              <Menu className="size-5" />
            </button>
            <p className="truncate text-sm font-semibold">
              {activeAgent ? (
                <span className="inline-flex items-center gap-1.5">
                  <Bot className="size-4" style={{ color: activeAgent.spec?.color ?? "#FFD23F" }} />{" "}
                  {activeAgent.name}
                </span>
              ) : (
                <span>
                  Nexus <span className="text-primary">IA</span>
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setFunctionsOpen(true)}
              className="grid size-9 place-items-center rounded-lg hover:bg-white/[0.06]"
              aria-label="Funções"
            >
              <LayoutGrid className="size-[18px] text-primary" />
            </button>
            <button
              onClick={() => newChat(null)}
              className="grid size-9 place-items-center rounded-lg hover:bg-white/[0.06]"
              aria-label="Nova conversa"
            >
              <SquarePen className="size-[18px]" />
            </button>
          </div>
        </header>

        {/* mensagens */}
        <div className="min-h-0 flex-1 overflow-y-auto px-3 sm:px-6" aria-live="polite">
          {!messages.length ? (
            <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center pb-6 text-center">
              {activeAgent ? (
                <>
                  <div
                    className="grid size-20 place-items-center rounded-3xl border border-white/10 backdrop-blur"
                    style={{ background: `${activeAgent.spec?.color ?? "#FFD23F"}1f` }}
                  >
                    <Bot
                      className="size-10"
                      style={{ color: activeAgent.spec?.color ?? "#FFD23F" }}
                    />
                  </div>
                  <h1 className="mt-4 font-display text-3xl font-semibold">{activeAgent.name}</h1>
                  <p className="mt-1 max-w-md text-sm text-muted-foreground">
                    {activeAgent.spec?.description}
                  </p>
                  <p className="mt-4 rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm italic backdrop-blur">
                    “{activeAgent.spec?.greeting}”
                  </p>
                </>
              ) : (
                <>
                  <NexoMascot size={112} state={pending ? "thinking" : "idle"} />
                  <h1 className="mt-3 font-display text-3xl font-semibold sm:text-4xl">
                    Como posso <span className="nx-gold-text">ajudar</span>?
                  </h1>
                  <div className="mt-7 grid w-full gap-2 sm:grid-cols-2">
                    {SUGGESTIONS.map((s) => (
                      <button
                        key={s.text}
                        onClick={() => {
                          setTool(s.tool);
                          if (taRef.current) {
                            taRef.current.value = s.text;
                            taRef.current.style.height = "auto";
                            taRef.current.style.height = `${Math.min(taRef.current.scrollHeight, 220)}px`;
                          }
                          setHasInput(Boolean(s.text.trim()));
                          taRef.current?.focus();
                        }}
                        className="flex items-start gap-2.5 rounded-2xl border border-white/10 bg-black/35 p-3 text-left text-[13px] leading-snug text-foreground/85 backdrop-blur transition hover:border-primary/40 hover:bg-black/50"
                      >
                        <s.icon className="mt-0.5 size-4 shrink-0 text-primary" />
                        {s.text}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-6 py-4">
              {messages.map((m) => (
                <MessageView
                  key={m.id}
                  m={m}
                  canRegenerate={m.id === lastAssistantId && !pending}
                  onRegenerate={regenerate}
                  onTalk={(slug) => {
                    agents.refetch();
                    newChat(slug);
                  }}
                  conversationId={activeId}
                  onProjectMessage={(msg) => {
                    if (msg) setMessages((x) => [...x.map((y) => (y.id === m.id ? { ...y, meta: { ...y.meta, approved: true } } : y)), msg]);
                    else {
                      setTool("project");
                      setTimeout(() => taRef.current?.focus(), 50);
                    }
                  }}
                />
              ))}
              <div ref={endRef} />
            </div>
          )}
        </div>

        {/* campo de mensagem */}
        <div className="px-3 pb-3 pt-1 sm:px-6">
          <div className="relative mx-auto max-w-3xl">
            {plusOpen ? (
              <div
                className="absolute bottom-full left-0 z-20 mb-2 w-64 rounded-2xl border border-white/10 bg-[oklch(0.15_0.006_250/0.96)] p-1.5 shadow-2xl backdrop-blur-xl"
                role="menu"
              >
                <button
                  role="menuitem"
                  onClick={() => {
                    setPlusOpen(false);
                    fileRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm hover:bg-white/[0.07]"
                >
                  <Paperclip className="size-4 text-primary" /> Anexar arquivo ou foto
                </button>
                <div className="my-1 h-px bg-white/10" />
                {TOOLS.map((t) => (
                  <button
                    key={t.id}
                    role="menuitem"
                    onClick={() => {
                      setTool(t.id);
                      setPlusOpen(false);
                      taRef.current?.focus();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm hover:bg-white/[0.07]"
                  >
                    <t.icon className="size-4 text-primary" /> {t.label}
                  </button>
                ))}
                <div className="my-1 h-px bg-white/10" />
                <button
                  role="menuitem"
                  onClick={() => {
                    setPlusOpen(false);
                    setSkillsOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm hover:bg-white/[0.07]"
                >
                  <BookOpenCheck className="size-4 text-primary" /> Escolher skills{" "}
                  {forcedSkills.length ? `(${forcedSkills.length})` : "(automático)"}
                </button>
                <button
                  role="menuitem"
                  title="Quando um pedido usa skill, a Nexus chama o Claude no Puter primeiro"
                  onClick={async () => {
                    setPlusOpen(false);
                    if (puter) {
                      await disconnectPuter();
                      setPuter(false);
                      toast.success("Claude no Puter desligado");
                      return;
                    }
                    try {
                      await connectPuter();
                      setPuter(true);
                      toast.success("Claude no Puter ligado: pedidos com skill vão primeiro para ele");
                    } catch (e: any) {
                      toast.error(String(e?.message ?? "Não deu para conectar ao Puter"));
                    }
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm hover:bg-white/[0.07]"
                >
                  <Sparkles className="size-4 text-primary" /> Claude no Puter{" "}
                  <span className={puter ? "text-[var(--color-cyan)]" : "text-muted-foreground"}>
                    {puter ? "(ligado)" : "(conectar)"}
                  </span>
                </button>
                <button
                  role="menuitem"
                  title="Planeja, faz em passos, outra IA confere e junta tudo. Mais lento, resultado melhor."
                  onClick={() => {
                    setPlusOpen(false);
                    toggleTurbo();
                    toast.success(turbo ? "Modo Turbo desligado" : "Modo Turbo ligado");
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm hover:bg-white/[0.07]"
                >
                  <Zap className="size-4 text-primary" /> Modo Turbo{" "}
                  <span className={turbo ? "text-[var(--color-cyan)]" : "text-muted-foreground"}>
                    {turbo ? "(ligado)" : "(desligado)"}
                  </span>
                </button>
              </div>
            ) : null}

            <div className="rounded-[26px] border border-white/12 bg-[oklch(0.16_0.006_250/0.85)] p-2 shadow-[0_10px_40px_-10px_rgba(0,0,0,0.8)] backdrop-blur-xl focus-within:border-primary/45">
              {attachments.length || tool !== "chat" || forcedSkills.length || turbo ? (
                <div className="flex flex-wrap gap-1.5 px-2 pb-1.5 pt-1">
                  {tool !== "chat" && currentTool ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-2.5 py-1 text-xs text-primary">
                      <currentTool.icon className="size-3.5" /> {currentTool.label}
                      <button onClick={() => setTool("chat")} aria-label="Remover ferramenta">
                        <X className="size-3" />
                      </button>
                    </span>
                  ) : null}
                  {turbo ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-2.5 py-1 text-xs text-primary">
                      <Zap className="size-3.5" /> Turbo
                      <button onClick={toggleTurbo} aria-label="Desligar Modo Turbo">
                        <X className="size-3" />
                      </button>
                    </span>
                  ) : null}
                  {forcedSkills.length ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-cyan)]/15 px-2.5 py-1 text-xs text-[var(--color-cyan)]">
                      <BookOpenCheck className="size-3.5" /> {forcedSkills.length} skill(s)
                      <button
                        onClick={() => setForcedSkills([])}
                        aria-label="Voltar skills para automático"
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ) : null}
                  {attachments.map((a, i) => (
                    <span
                      key={i}
                      className="inline-flex max-w-[200px] items-center gap-1.5 rounded-full border border-white/10 bg-black/30 px-2 py-1 text-xs"
                    >
                      {a.kind === "image" ? (
                        <img src={a.preview || a.data} alt="" className="size-4 rounded object-cover" />
                      ) : (
                        <Paperclip className="size-3" />
                      )}
                      <span className="truncate">{a.name}</span>
                      {a.kind === "image" && (tool === "project" || lastIsProject) ? (
                        <button
                          onClick={() =>
                            setAttachments((x) => x.map((y, k) => (k === i ? { ...y, mode: y.mode === "site" ? "ref" : "site" } : y)))
                          }
                          className={`shrink-0 rounded-full px-1.5 text-[10px] ${a.mode === "site" ? "bg-primary/20 text-primary" : "bg-white/10 text-muted-foreground"}`}
                          title="Toque para trocar"
                        >
                          {a.mode === "site" ? "usar no site" : "referência"}
                        </button>
                      ) : null}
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
              <div className="flex items-end gap-1.5">
                <input
                  ref={fileRef}
                  type="file"
                  multiple
                  className="hidden"
                  accept="image/*,.txt,.md,.csv,.json,.js,.jsx,.ts,.tsx,.py,.html,.css,.sql,.xml,.yml,.yaml,.log"
                  onChange={(e) => onFiles(e.target.files)}
                />
                <button
                  onClick={() => setPlusOpen((v) => !v)}
                  aria-label="Ferramentas"
                  aria-expanded={plusOpen}
                  className={`grid size-10 shrink-0 place-items-center rounded-full transition ${plusOpen ? "rotate-45 bg-white/10" : "hover:bg-white/[0.08]"}`}
                >
                  <Plus className="size-5" />
                </button>
                <label htmlFor="nexus-input" className="sr-only">
                  Mensagem
                </label>
                <textarea
                  id="nexus-input"
                  ref={taRef}
                  rows={1}
                  onChange={(e) => {
                    setHasInput(Boolean(e.target.value.trim()));
                    e.currentTarget.style.height = "auto";
                    e.currentTarget.style.height = `${Math.min(e.currentTarget.scrollHeight, 220)}px`;
                  }}
                  onFocus={() => setPlusOpen(false)}
                  enterKeyHint="enter"
                  onKeyDown={(e) => {
                    // No celular (tela de toque), Enter pula linha; o envio fica no botão.
                    const touch = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
                    if (e.key === "Enter" && !e.shiftKey && !touch && !e.nativeEvent.isComposing) {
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
                  placeholder={
                    currentTool?.hint ??
                    (activeAgent ? `Mensagem para ${activeAgent.name}` : "Pergunte qualquer coisa")
                  }
                  className="max-h-[220px] min-h-[40px] flex-1 resize-none bg-transparent px-1 py-2.5 text-base outline-none placeholder:text-muted-foreground/70 sm:text-[15px]"
                />
                <button
                  onClick={submit}
                  disabled={pending || (!hasInput && !attachments.length)}
                  aria-label="Enviar"
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition disabled:bg-white/10 disabled:text-muted-foreground"
                >
                  {pending ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <ArrowUp className="size-5" strokeWidth={2.5} />
                  )}
                </button>
              </div>
            </div>
            <p className="mt-1.5 text-center text-[10.5px] text-muted-foreground">
              A Nexus pode errar. Confira informações importantes.
            </p>
          </div>
        </div>
      </main>

      {/* Funções */}
      {functionsOpen ? (
        <div
          className="fixed inset-0 z-50 grid place-items-end bg-black/60 sm:place-items-center"
          onClick={() => setFunctionsOpen(false)}
        >
          <div
            className="max-h-[88dvh] w-full overflow-y-auto rounded-t-3xl border border-white/10 bg-[oklch(0.13_0.005_250/0.97)] p-4 backdrop-blur-xl sm:max-w-3xl sm:rounded-3xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Funções da Nexus"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold">Funções</h2>
              <button
                onClick={() => setFunctionsOpen(false)}
                aria-label="Fechar"
                className="grid size-8 place-items-center rounded-lg hover:bg-white/10"
              >
                <X className="size-4" />
              </button>
            </div>
            {FUNCTION_GROUPS.map((g) => (
              <div key={g} className="mt-4">
                <p className="nx-eyebrow">{g}</p>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {FUNCTIONS.filter((f) => f.group === g).map((f) => (
                    <a
                      key={f.id}
                      href={`/admin#${f.id}`}
                      className="group flex items-start gap-2.5 rounded-2xl border border-white/10 bg-white/[0.03] p-3 transition hover:border-primary/40 hover:bg-primary/[0.06]"
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-primary/25 bg-primary/10">
                        <f.icon className="size-4 text-primary" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{f.label}</span>
                        <span className="block truncate text-[11px] text-muted-foreground">
                          {f.hint}
                        </span>
                      </span>
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Skills manuais */}
      {skillsOpen ? (
        <div
          className="fixed inset-0 z-50 grid place-items-end bg-black/60 sm:place-items-center"
          onClick={() => setSkillsOpen(false)}
        >
          <div
            className="max-h-[80dvh] w-full overflow-y-auto rounded-t-3xl border border-white/10 bg-[oklch(0.13_0.005_250/0.97)] p-4 sm:max-w-md sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Escolher skills"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold">Skills</h2>
              <button onClick={() => setSkillsOpen(false)} aria-label="Fechar">
                <X className="size-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Sem nada marcado, a Nexus escolhe sozinha. Marque até 3 para forçar.
            </p>
            <div className="mt-3 space-y-1">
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
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm hover:bg-white/[0.06]"
                  >
                    <span
                      className={`grid size-5 place-items-center rounded-md border ${on ? "border-primary bg-primary text-primary-foreground" : "border-white/20"}`}
                    >
                      {on ? <Check className="size-3.5" /> : null}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate">{s.name}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {s.description}
                      </span>
                    </span>
                  </button>
                );
              })}
              {!chatSkills.length ? (
                <p className="py-3 text-sm text-muted-foreground">Nenhuma skill ativa.</p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ConversationRow({
  c,
  active,
  onOpen,
  onPin,
  onRename,
  onDelete,
}: {
  c: any;
  active: boolean;
  onOpen: () => void;
  onPin: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const [menu, setMenu] = useState(false);
  return (
    <div
      className={`group relative flex items-center rounded-lg ${active ? "bg-white/[0.08]" : "hover:bg-white/[0.05]"}`}
    >
      <button
        onClick={onOpen}
        className="min-w-0 flex-1 truncate px-2.5 py-1.5 text-left text-sm"
        title={c.title}
      >
        {c.pinned ? <Pin className="mr-1.5 inline size-3 text-primary" /> : null}
        {c.agent_slug ? <Bot className="mr-1.5 inline size-3 text-[var(--color-cyan)]" /> : null}
        {c.title}
      </button>
      <button
        onClick={() => setMenu((v) => !v)}
        aria-label="Opções da conversa"
        className="mr-1 grid size-7 place-items-center rounded-md text-muted-foreground opacity-70 hover:bg-white/10 hover:text-foreground lg:opacity-0 lg:group-hover:opacity-100"
      >
        <MoreHorizontal className="size-4" />
      </button>
      {menu ? (
        <div
          className="absolute right-1 top-8 z-30 w-40 rounded-xl border border-white/10 bg-[oklch(0.16_0.006_250)] p-1 shadow-xl"
          onMouseLeave={() => setMenu(false)}
        >
          <button
            onClick={() => (setMenu(false), onPin())}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-white/[0.07]"
          >
            {c.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}{" "}
            {c.pinned ? "Desafixar" : "Fixar"}
          </button>
          <button
            onClick={() => (setMenu(false), onRename())}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-white/[0.07]"
          >
            <PenLine className="size-3.5" /> Renomear
          </button>
          <button
            onClick={() => (setMenu(false), onDelete())}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-destructive hover:bg-destructive/10"
          >
            <Trash2 className="size-3.5" /> Apagar
          </button>
        </div>
      ) : null}
    </div>
  );
}

function MessageView({
  m,
  onTalk,
  canRegenerate,
  onRegenerate,
  onProjectMessage,
  conversationId,
}: {
  conversationId?: string | null;
  m: Msg;
  onTalk?: (slug: string) => void;
  canRegenerate?: boolean;
  onRegenerate?: () => void;
  onProjectMessage?: (msg: Msg | null) => void;
}) {
  const [copied, setCopied] = useState(false);
  const feedback = useServerFn(chatFeedback);
  const [vote, setVote] = useState<"up" | "down" | null>((m as any).meta?.vote ?? null);
  const sendVote = async (v: "up" | "down") => {
    setVote(v);
    try {
      await feedback({ data: { messageId: Number(m.id), vote: v } });
    } catch {
      setVote(null);
    }
  };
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
                    className="max-h-40 rounded-xl border border-white/10 object-cover"
                  />
                ) : (
                  <span
                    key={i}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs text-muted-foreground"
                  >
                    <Paperclip className="size-3" /> {a.name}
                  </span>
                ),
              )}
            </div>
          ) : null}
          {m.content ? (
            <div className="whitespace-pre-wrap rounded-3xl bg-white/[0.09] px-4 py-2.5 text-[15px] leading-relaxed backdrop-blur">
              {m.content}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  if (m.pending || m.meta?.pending) {
    const label =
      m.meta?.tool === "project"
        ? "estudando o pedido e montando o plano"
        : m.meta?.tool === "agent"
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
    const progressLabel = m.meta?.progress?.label || label;
    return (
      <div className="flex items-center gap-3">
        <NexoMascot
          size={34}
          compact
          state={m.meta?.tool && m.meta.tool !== "chat" ? "working" : "thinking"}
        />
        <span className="text-sm text-muted-foreground">
          {progressLabel}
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
        <div className="prose-nexus text-[15px] leading-relaxed">
          <Markdown>{m.content}</Markdown>
        </div>
        {(m.attachments ?? []).map((a: any, i: number) =>
          a.kind === "image" ? (
            <a key={i} href={a.url} target="_blank" rel="noreferrer" className="mt-2 block">
              <img
                src={a.url}
                alt="Imagem gerada pela Nexus"
                className="max-h-[420px] rounded-2xl border border-white/10"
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
              className="mt-2 max-h-[420px] w-full rounded-2xl border border-white/10"
            />
          ) : null,
        )}
        {meta.draft ? <AgentDraftCard draft={meta.draft} onTalk={onTalk} /> : null}
        {meta.tool === "project" && meta.phase === "plan" && typeof m.id === "number" ? (
          <ProjectPlanActions messageId={m.id} approved={Boolean(meta.approved)} onMessage={onProjectMessage} />
        ) : null}
        {meta.tool === "project" && meta.phase === "build" && meta.jobId ? (
          <ProjectLive jobId={meta.jobId} conversationId={conversationId} onMessage={(msg) => onProjectMessage?.(msg)} />
        ) : null}
        {meta.sources?.length ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {meta.sources.map((src: any, i: number) => (
              <a
                key={src.url}
                href={src.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex max-w-[240px] items-center gap-1 rounded-full border border-white/10 bg-black/30 px-2 py-0.5 text-[10.5px] text-muted-foreground hover:border-primary/40 hover:text-foreground"
              >
                <span className="text-primary">[{i + 1}]</span>
                <span className="truncate">{src.title}</span>
                <ExternalLink className="size-2.5 shrink-0" />
              </a>
            ))}
          </div>
        ) : null}
        <div className="mt-2 flex flex-wrap items-center gap-x-1 gap-y-1 text-[11px] text-muted-foreground">
          {m.content ? (
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(m.content);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 hover:bg-white/[0.07] hover:text-foreground"
              aria-label="Copiar resposta"
            >
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            </button>
          ) : null}
          {typeof m.id === "number" && meta.ok ? (
            <>
              <button
                onClick={() => sendVote("up")}
                className={`inline-flex items-center rounded-md px-1.5 py-1 hover:bg-white/[0.07] ${vote === "up" ? "text-[var(--color-cyan)]" : "hover:text-foreground"}`}
                aria-label="Gostei: a Nexus aprende com esta resposta"
                aria-pressed={vote === "up"}
              >
                <ThumbsUp className="size-3.5" />
              </button>
              <button
                onClick={() => sendVote("down")}
                className={`inline-flex items-center rounded-md px-1.5 py-1 hover:bg-white/[0.07] ${vote === "down" ? "text-destructive" : "hover:text-foreground"}`}
                aria-label="Não gostei"
                aria-pressed={vote === "down"}
              >
                <ThumbsDown className="size-3.5" />
              </button>
            </>
          ) : null}
          {canRegenerate ? (
            <button
              onClick={onRegenerate}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 hover:bg-white/[0.07] hover:text-foreground"
              aria-label="Regenerar resposta"
            >
              <RefreshCw className="size-3.5" />
            </button>
          ) : null}
          {meta.providerName || meta.provider ? (
            <span className="ml-1 font-mono">
              {meta.providerName ?? meta.provider}
              {meta.latencyMs ? ` · ${(meta.latencyMs / 1000).toFixed(1)}s` : ""}
            </span>
          ) : null}
          {meta.turbo ? (
            <span className="rounded-full border border-primary/40 px-1.5 text-primary" title={(meta.turbo.steps ?? []).join(" → ")}>
              Turbo · {meta.turbo.calls} chamadas
            </span>
          ) : null}
          {meta.learned ? (
            <span className="rounded-full border border-white/15 px-1.5" title="Usou a biblioteca e exemplos que você aprovou">
              estudou {meta.learned}
            </span>
          ) : null}
          {(meta.skills ?? []).map((s: any) => (
            <span
              key={s.slug}
              className="rounded-full border border-[var(--color-cyan)]/30 px-1.5 text-[var(--color-cyan)]"
            >
              {s.name}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

