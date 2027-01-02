// Voz Nexus — TTS + clonagem de voz (alternativa gratuita ao ElevenLabs).
// Aba separada, aditiva: usa a fila de voz (circular) e provedores já cadastrados.
import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { VoiceGhBox } from "./VoiceGhBox";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Mic,
  Square,
  Volume2,
  Users,
  RefreshCw,
  ListChecks,
  PlugZap,
  BookOpen,
  Loader2,
  Trash2,
  ClipboardCopy,
  CircleCheck,
  CircleX,
  Clock3,
} from "lucide-react";
import {
  mqBridgeStatus,
  mqBridgeVoices,
  mqCreateVoice,
  mqDeleteVoice,
  mqGenerate,
  mqImportBridgeVoice,
  mqListJobs,
  mqListVoices,
  mqRefreshQueue,
  mqRotation,
  mqSpeakVoice,
} from "@/lib/nexus/media/media.functions";

type Tab = "tts" | "clone" | "voices" | "rotation" | "jobs" | "api" | "tutorial";

const TABS: { id: Tab; label: string; icon: any }[] = [
  { id: "tts", label: "TTS", icon: Volume2 },
  { id: "clone", label: "Clonar voz", icon: Mic },
  { id: "voices", label: "Vozes", icon: Users },
  { id: "rotation", label: "Fila de voz", icon: RefreshCw },
  { id: "jobs", label: "Jobs", icon: ListChecks },
  { id: "api", label: "API / n8n", icon: PlugZap },
  { id: "tutorial", label: "Tutorial", icon: BookOpen },
];

function Card({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon?: any;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        {Icon && <Icon className="size-[15px] text-primary" strokeWidth={1.75} />}
        {title}
      </h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Copy({ value }: { value: string }) {
  return (
    <button
      onClick={() => {
        navigator.clipboard.writeText(value);
        toast.success("Copiado");
      }}
      className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground"
    >
      <ClipboardCopy className="size-[12px]" strokeWidth={1.75} /> Copiar
    </button>
  );
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 8192)
    bin += String.fromCharCode(...buf.subarray(i, i + 8192));
  return btoa(bin);
}

type BridgeProviderOpt = "free" | "elevenlabs" | "cartesia";

export function VoicePanel() {
  const [tab, setTab] = useState<Tab>("tts");
  const [text, setText] = useState("");
  const [voice, setVoice] = useState("Kore");
  const [language, setLanguage] = useState("pt");
  const [voiceId, setVoiceId] = useState("");
  // Ajustes da clonagem (Chatterbox): mais emoção e menos rigidez = fala menos "lida".
  const [exaggeration, setExaggeration] = useState(0.6);
  const [cfg, setCfg] = useState(0.3);
  const [result, setResult] = useState<any>(null);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [provider, setProvider] = useState<BridgeProviderOpt>("free");
  // Motor de voz: "auto" = fila normal; "kaggle" = CosyVoice (notebook 1); "kaggle-hd" = XTTS PT (notebook 2).
  const [voiceEngine, setVoiceEngine] = useState<"auto" | "kaggle" | "kaggle-hd">("auto");
  const [importProvider, setImportProvider] = useState<"elevenlabs" | "cartesia">("elevenlabs");
  const [remoteList, setRemoteList] = useState<any[]>([]);
  const [recorded, setRecorded] = useState<Blob | null>(null);
  const [sampleUrlLocal, setSampleUrlLocal] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<number | null>(null);

  const generate = useServerFn(mqGenerate);
  const listVoices = useServerFn(mqListVoices);
  const createVoice = useServerFn(mqCreateVoice);
  const deleteVoice = useServerFn(mqDeleteVoice);
  const rotation = useServerFn(mqRotation);
  const refreshQueue = useServerFn(mqRefreshQueue);
  const listJobs = useServerFn(mqListJobs);
  const speakVoice = useServerFn(mqSpeakVoice);
  const bridgeStatus = useServerFn(mqBridgeStatus);
  const bridgeVoices = useServerFn(mqBridgeVoices);
  const importBridgeVoice = useServerFn(mqImportBridgeVoice);

  const bridge = useQuery({ queryKey: ["mq-bridge"], queryFn: () => bridgeStatus() });
  const voices = useQuery({ queryKey: ["mq-voices"], queryFn: () => listVoices() });

  const rot = useQuery({
    queryKey: ["mq-rotation", "voice"],
    queryFn: () => rotation({ data: { queue: "voice" } }),
    refetchInterval: 15_000,
  });
  const jobs = useQuery({
    queryKey: ["mq-jobs", "voice"],
    queryFn: () => listJobs({ data: { queue: "voice" } }),
    refetchInterval: 15_000,
  });

  const speak = useMutation({
    mutationFn: (clone: boolean) =>
      clone
        ? speakVoice({
            data: {
              voiceId,
              text,
              language,
              exaggeration,
              cfg,
              provider: voiceEngine === "auto" ? undefined : voiceEngine,
            },
          })
        : generate({
            data: {
              kind: "tts",
              text,
              voice,
              language,
              provider: voiceEngine === "auto" ? undefined : voiceEngine,
            },
          }),
    onSuccess: (r: any) => {
      setResult(r);
      if (r.ok) toast.success(`Áudio gerado por ${r.model}`);
      else toast.error(r.error ?? "Falhou");
      jobs.refetch();
      rot.refetch();
    },
    onError: (e: any) => toast.error(e?.message ?? "Erro"),
  });

  const startRec = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        setRecorded(blob);
        setSampleUrlLocal(URL.createObjectURL(blob));
        if (fileRef.current) fileRef.current.value = "";
        if (timerRef.current) window.clearInterval(timerRef.current);
        setRecording(false);
      };
      recRef.current = rec;
      rec.start();
      setSeconds(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch {
      toast.error("Não foi possível acessar o microfone");
    }
  };
  const stopRec = () => recRef.current?.stop();

  const addVoice = useMutation({
    mutationFn: async () => {
      const file = fileRef.current?.files?.[0];
      const blob: Blob | null = recorded ?? file ?? null;
      if (!blob) throw new Error("Grave ou envie a amostra da voz (15-60s)");
      if (provider !== "free" && !bridge.data?.[provider])
        throw new Error(`Configure a chave de API do ${provider} primeiro`);
      // Converte qualquer formato (WhatsApp .opus, .m4a, .mp3, gravação .webm) em WAV limpo:
      // os clonadores gratuitos falhavam com arquivos enviados em outros formatos.
      const { audioToCleanWav } = await import("@/lib/audio/to-wav");
      // Fila gratuita (Chatterbox): o agente da amostra guarda o melhor trecho de 12 s.
      // Provedores pagos recebem até 30 s, que é o que eles pedem.
      const wav = await audioToCleanWav(blob, 30, provider === "free" ? { bestSeconds: 12 } : {});
      wav.notes.forEach((n) => toast.message(n));
      if (wav.seconds < 6)
        throw new Error(
          `Amostra com só ${wav.seconds.toFixed(1)}s de fala. Envie pelo menos 6s (ideal 10–30s).`,
        );
      const b64 = await blobToBase64(wav.blob);
      const base = (file?.name ?? `gravacao-${Date.now()}`).replace(/\.[^.]+$/, "");
      return createVoice({
        data: {
          name,
          description: desc,
          language,
          provider,
          engine: provider === "free" ? "xtts" : provider,
          seconds: Math.round(wav.seconds),
          fileName: `${base}.wav`,
          fileBase64: b64,
          contentType: "audio/wav",
        },
      });
    },
    onSuccess: () => {
      toast.success(provider === "free" ? "Voz cadastrada na fila" : `Voz clonada no ${provider}`);
      setName("");
      setDesc("");
      setRecorded(null);
      setSampleUrlLocal(null);
      if (fileRef.current) fileRef.current.value = "";
      voices.refetch();
    },
    onError: (e: any) => toast.error(e?.message ?? "Erro"),
  });

  const remoteVoices = useMutation({
    mutationFn: () => bridgeVoices({ data: { provider: importProvider } }),
    onSuccess: (r: any) => {
      if (!r.ok) return toast.error(r.error ?? "Falha ao listar vozes");
      setRemoteList(r.voices ?? []);
    },
    onError: (e: any) => toast.error(e?.message ?? "Erro"),
  });

  const importVoice = useMutation({
    mutationFn: (d: {
      provider: "elevenlabs" | "cartesia";
      externalVoiceId: string;
      name: string;
      language?: string;
    }) => importBridgeVoice({ data: d }),
    onSuccess: () => {
      toast.success("Voz importada");
      voices.refetch();
    },
    onError: (e: any) => toast.error(e?.message ?? "Erro"),
  });

  const removeVoice = useMutation({
    mutationFn: (id: string) => deleteVoice({ data: { id } }),
    onSuccess: () => {
      toast.success("Voz removida");
      voices.refetch();
    },
  });

  const refresh = useMutation({
    mutationFn: () => refreshQueue({ data: { queue: "voice" } }),
    onSuccess: (r: any) => {
      toast.success(`Fila de voz atualizada (+${r.added.length} / -${r.removed.length})`);
      rot.refetch();
    },
  });

  const base = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <div className="flex flex-col gap-4">
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex shrink-0 items-center gap-2 rounded-md border px-3 py-2 text-xs ${
              tab === t.id
                ? "border-primary/50 bg-primary/15 text-primary"
                : "border-border text-muted-foreground"
            }`}
          >
            <t.icon className="size-[14px]" strokeWidth={1.75} />
            {t.label}
          </button>
        ))}
      </div>

      {(tab === "tts" || tab === "clone") && (
        <>
          <Card
            title={tab === "tts" ? "Texto → voz" : "Falar com voz clonada"}
            icon={tab === "tts" ? Volume2 : Mic}
          >
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={4}
              placeholder="Digite o texto que a Nexus deve falar..."
              className="w-full rounded-md border border-border bg-background p-3 text-sm outline-none focus:border-primary/50"
            />
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              <label className="flex items-center gap-2">
                Idioma
                <input
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-16 rounded-md border border-border bg-background px-2 py-1"
                />
              </label>
              {tab === "tts" ? (
                <>
                  <label className="flex items-center gap-2">
                    Voz clonada
                    <select
                      value={voiceId}
                      onChange={(e) => setVoiceId(e.target.value)}
                      className="rounded-md border border-border bg-background px-2 py-1"
                    >
                      <option value="">nenhuma (modelo base)</option>
                      {(voices.data ?? []).map((v: any) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!voiceId && (
                    <label className="flex items-center gap-2">
                      Voz do modelo
                      <input
                        value={voice}
                        onChange={(e) => setVoice(e.target.value)}
                        className="w-32 rounded-md border border-border bg-background px-2 py-1"
                      />
                    </label>
                  )}
                </>
              ) : (
                <label className="flex items-center gap-2">
                  Voz clonada
                  <select
                    value={voiceId}
                    onChange={(e) => setVoiceId(e.target.value)}
                    className="rounded-md border border-border bg-background px-2 py-1"
                  >
                    <option value="">selecione</option>
                    {(voices.data ?? []).map((v: any) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {(tab === "clone" || Boolean(voiceId)) && (
              <div className="mt-3 grid gap-3 rounded-xl border border-white/[0.07] bg-black/20 p-3 sm:grid-cols-2">
                <label className="text-xs">
                  <span className="flex justify-between text-muted-foreground">
                    Emoção <b className="text-foreground tabular-nums">{exaggeration.toFixed(2)}</b>
                  </span>
                  <input
                    type="range"
                    min={0.25}
                    max={1.2}
                    step={0.05}
                    value={exaggeration}
                    onChange={(e) => setExaggeration(Number(e.target.value))}
                    className="mt-1 w-full accent-[var(--color-primary)]"
                  />
                  <span className="text-[10.5px] text-muted-foreground">
                    Mais alto = fala mais viva e expressiva.
                  </span>
                </label>
                <label className="text-xs">
                  <span className="flex justify-between text-muted-foreground">
                    Semelhança × naturalidade{" "}
                    <b className="text-foreground tabular-nums">{cfg.toFixed(2)}</b>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={cfg}
                    onChange={(e) => setCfg(Number(e.target.value))}
                    className="mt-1 w-full accent-[var(--color-primary)]"
                  />
                  <span className="text-[10.5px] text-muted-foreground">
                    Baixo = mais natural e com menos sotaque da amostra. Alto = mais preso à
                    amostra.
                  </span>
                </label>
                <p className="text-[10.5px] text-muted-foreground sm:col-span-2">
                  Usa só os primeiros 12 s da amostra e divide textos longos em partes de até 280
                  caracteres (cada parte gasta cota de GPU).
                </p>
              </div>
            )}
            {tab === "tts" && (
              <p className="mt-2 text-[11px] text-muted-foreground">
                Sem voz clonada a Nexus usa a fila circular de modelos (Gemini TTS, MeloTTS, Kokoro,
                Google TTS sem chave). Com voz clonada, fala com a sua voz.
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-muted-foreground">Motor:</span>
              {([
                ["auto", "Automático"],
                ["kaggle", "Kaggle · CosyVoice"],
                ["kaggle-hd", "Kaggle · XTTS PT"],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setVoiceEngine(id)}
                  className={`rounded-md border px-3 py-1.5 text-xs ${
                    voiceEngine === id
                      ? "border-primary/50 bg-primary/15 text-primary"
                      : "border-border text-muted-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {voiceEngine !== "auto" && (
              <p className="mt-1 text-[10.5px] text-muted-foreground">
                {voiceEngine === "kaggle"
                  ? "Voz na sua GPU do Kaggle (CosyVoice, notebook 1)."
                  : "Voz na 2ª GPU do Kaggle (XTTS, melhor em português, notebook 2)."}{" "}
                O notebook precisa estar ligado (ou a Nexus liga sozinha).
              </p>
            )}
            <button
              onClick={() => speak.mutate(tab === "clone" || (tab === "tts" && Boolean(voiceId)))}
              disabled={speak.isPending || !text.trim() || (tab === "clone" && !voiceId)}
              className="mt-3 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              {speak.isPending ? (
                <Loader2 className="size-[14px] animate-spin" />
              ) : (
                <Volume2 className="size-[14px]" />
              )}
              {speak.isPending ? "Gerando..." : "Gerar áudio"}
            </button>
            {(tab === "clone" || (tab === "tts" && Boolean(voiceId))) && voiceId ? (
              <VoiceGhBox voiceId={voiceId} text={text} />
            ) : null}
          </Card>

          {result && (
            <Card title="Áudio" icon={result.ok ? CircleCheck : CircleX}>
              {result.ok ? (
                <div className="flex flex-col gap-2">
                  <p className="text-xs text-muted-foreground">
                    {result.provider} · {result.model} · {result.latencyMs}ms
                  </p>
                  <audio src={result.url} controls className="w-full" />
                  {Array.isArray(result.notes) && result.notes.length > 0 && (
                    <ul className="mt-2 space-y-1 rounded-lg border border-primary/15 bg-primary/[0.04] p-2 text-[11px] text-muted-foreground">
                      {result.notes.map((n: string) => (
                        <li key={n}>• {n}</li>
                      ))}
                    </ul>
                  )}
                  <div className="flex gap-2">
                    <a
                      href={result.url}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-md border border-border px-2 py-1 text-[11px]"
                    >
                      Baixar
                    </a>
                    <Copy value={result.url} />
                  </div>
                </div>
              ) : (
                <p className="text-xs text-destructive">{result.error}</p>
              )}
            </Card>
          )}

          {tab === "clone" && (
            <>
              <Card title="Clonar uma voz agora" icon={Mic}>
                <div className="flex flex-col gap-3 text-xs">
                  <div className="rounded-md border border-primary/30 bg-primary/5 p-2.5 text-[11px] text-muted-foreground">
                    <p className="font-medium text-foreground">Requisitos da amostra de voz</p>
                    <ul className="mt-1 list-disc pl-4">
                      <li>
                        Envie ou grave <strong>a própria voz que será clonada</strong> — nome e
                        descrição não bastam.
                      </li>
                      <li>
                        Duração: mínimo 6s, ideal <strong>15 a 60s</strong> de fala contínua.
                      </li>
                      <li>
                        Somente <strong>um falante</strong>, sem música, ruído, eco ou trilha ao
                        fundo.
                      </li>
                      <li>Fale no mesmo idioma que será usado depois, em ritmo natural.</li>
                      <li>
                        Qualquer formato: WAV, MP3, M4A, OGG ou áudio do WhatsApp — a Nexus converte
                        sozinha.
                      </li>
                      <li>Voz masculina ou feminina: a clonagem copia o timbre da amostra.</li>
                    </ul>
                  </div>

                  <label className="flex flex-wrap items-center gap-2">
                    Serviço de clonagem
                    <select
                      value={provider}
                      onChange={(e) => setProvider(e.target.value as any)}
                      className="rounded-md border border-border bg-background px-2 py-1"
                    >
                      <option value="free">Nexus (XTTS / Chatterbox — recomendado)</option>
                      <option value="elevenlabs">
                        ElevenLabs {bridge.data?.elevenlabs ? "" : "(opcional — chave ausente)"}
                      </option>
                      <option value="cartesia">
                        Cartesia {bridge.data?.cartesia ? "" : "(opcional — chave ausente)"}
                      </option>
                    </select>
                  </label>
                  {provider === "free" && (
                    <p className="text-[11px] text-muted-foreground">
                      A clonagem usa <strong>XTTS v2</strong> e <strong>Chatterbox</strong> da fila
                      de voz e, se eles estiverem indisponíveis, os Spaces do Hugging Face
                      (Chatterbox Multilingual e F5-TTS). Nunca troca por uma voz genérica sem
                      avisar.
                    </p>
                  )}

                  {provider !== "free" && !bridge.data?.[provider] && (
                    <p className="text-[11px] text-destructive">
                      A chave de API do {provider} ainda não foi configurada neste projeto.
                    </p>
                  )}

                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Nome da voz (ex.: Minha voz PT-BR)"
                    className="rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                  <input
                    value={desc}
                    onChange={(e) => setDesc(e.target.value)}
                    placeholder="Descrição (opcional)"
                    className="rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => (recording ? stopRec() : startRec())}
                      className={`inline-flex items-center gap-2 rounded-md border px-3 py-2 ${
                        recording
                          ? "border-destructive/60 text-destructive"
                          : "border-border text-foreground"
                      }`}
                    >
                      {recording ? (
                        <Square className="size-[13px]" />
                      ) : (
                        <Mic className="size-[13px]" />
                      )}
                      {recording ? `Parar (${seconds}s)` : "Gravar pelo microfone"}
                    </button>
                    <span className="text-muted-foreground">ou</span>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="audio/*"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        setSampleUrlLocal(f ? URL.createObjectURL(f) : null);
                        setRecorded(null);
                        setSeconds(0);
                        if (f) {
                          try {
                            const { audioToCleanWav } = await import("@/lib/audio/to-wav");
                            const wav = await audioToCleanWav(f, 30);
                            setSeconds(Math.round(wav.seconds));
                            if (wav.seconds < 6)
                              toast.error("Amostra curta demais: envie pelo menos 6s de fala");
                            else if (provider === "free" && wav.seconds > 12)
                              toast.message(
                                "O agente da amostra vai guardar o melhor trecho de 12s dessa fala",
                              );
                            else if (wav.originalSeconds > 30)
                              toast.message("Vou usar os primeiros 30s de fala do arquivo");
                          } catch (err: any) {
                            toast.error(err?.message ?? "Não consegui ler esse áudio");
                          }
                        }
                      }}
                      className="text-xs"
                    />
                  </div>

                  {sampleUrlLocal && (
                    <div>
                      <p className="mb-1 text-[11px] text-muted-foreground">
                        Pré-escuta da amostra {seconds ? `(~${seconds}s)` : ""} — confirme que está
                        limpa antes de clonar.
                      </p>
                      <audio src={sampleUrlLocal} controls className="w-full" />
                    </div>
                  )}

                  <button
                    onClick={() => addVoice.mutate()}
                    disabled={addVoice.isPending}
                    className="inline-flex items-center gap-2 self-start rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
                  >
                    {addVoice.isPending ? (
                      <Loader2 className="size-[14px] animate-spin" />
                    ) : (
                      <Mic className="size-[14px]" />
                    )}
                    {addVoice.isPending ? "Clonando..." : "Clonar agora"}
                  </button>
                </div>
              </Card>

              <Card title="Importar voz já existente no provedor" icon={Users}>
                <div className="flex flex-col gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={importProvider}
                      onChange={(e) => setImportProvider(e.target.value as any)}
                      className="rounded-md border border-border bg-background px-2 py-1"
                    >
                      <option value="elevenlabs">ElevenLabs</option>
                      <option value="cartesia">Cartesia</option>
                    </select>
                    <button
                      onClick={() => remoteVoices.mutate()}
                      disabled={remoteVoices.isPending}
                      className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1"
                    >
                      {remoteVoices.isPending ? (
                        <Loader2 className="size-[12px] animate-spin" />
                      ) : (
                        <RefreshCw className="size-[12px]" />
                      )}
                      Listar vozes
                    </button>
                  </div>
                  <ul className="flex flex-col gap-2">
                    {(remoteList ?? []).map((v) => (
                      <li
                        key={v.id}
                        className="flex items-center gap-2 rounded-md border border-border p-2"
                      >
                        <span className="truncate">{v.name}</span>
                        <span className="text-[10px] uppercase text-muted-foreground">
                          {v.kind}
                        </span>
                        <button
                          onClick={() =>
                            importVoice.mutate({
                              provider: importProvider,
                              externalVoiceId: v.id,
                              name: v.name,
                              language,
                            })
                          }
                          className="ml-auto rounded-md border border-primary/50 bg-primary/10 px-2 py-1 text-primary"
                        >
                          Usar
                        </button>
                      </li>
                    ))}
                    {remoteList && remoteList.length === 0 && (
                      <li className="text-muted-foreground">Nenhuma voz encontrada na conta.</li>
                    )}
                  </ul>
                </div>
              </Card>
            </>
          )}
        </>
      )}

      {tab === "voices" && (
        <Card title="Vozes clonadas" icon={Users}>
          <ul className="flex flex-col gap-2">
            {(voices.data ?? []).map((v: any) => (
              <li key={v.id} className="rounded-md border border-border p-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{v.name}</span>
                  <span className="text-muted-foreground">{v.language}</span>
                  <button
                    onClick={() => removeVoice.mutate(v.id)}
                    className="ml-auto text-muted-foreground hover:text-destructive"
                    aria-label="Remover"
                  >
                    <Trash2 className="size-[13px]" />
                  </button>
                </div>
                {v.description && (
                  <p className="mt-1 text-[11px] text-muted-foreground">{v.description}</p>
                )}
                <audio src={v.sample_url} controls className="mt-2 w-full" />
                <p className="mt-1 text-[11px] text-muted-foreground">ID: {v.id}</p>
                {v.api_token && (
                  <div className="mt-2 rounded-md bg-muted/40 p-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-medium">Token da voz (n8n)</span>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(v.api_token);
                          toast.success("Token copiado");
                        }}
                        className="ml-auto text-[11px] text-primary"
                      >
                        copiar
                      </button>
                    </div>
                    <code className="mt-1 block break-all text-[10px] text-muted-foreground">
                      {v.api_token}
                    </code>
                    <pre className="mt-2 overflow-x-auto text-[10px] leading-relaxed text-muted-foreground">
                      {`POST ${typeof window !== "undefined" ? window.location.origin : ""}/api/public/v1/audio/speech
Authorization: Bearer ${v.api_token}
{ "input": "Olá do n8n!" }`}
                    </pre>
                  </div>
                )}
              </li>
            ))}
            {!voices.data?.length && (
              <li className="text-xs text-muted-foreground">Nenhuma voz cadastrada ainda.</li>
            )}
          </ul>
        </Card>
      )}

      {tab === "rotation" && (
        <Card title="Fila circular de voz (TTS + clone)" icon={RefreshCw}>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>Total {rot.data?.total ?? 0}</span>
            <span className="text-primary">Disponíveis {rot.data?.available ?? 0}</span>
            <span>Cooldown {rot.data?.cooling ?? 0}</span>
            <button
              onClick={() => refresh.mutate()}
              disabled={refresh.isPending}
              className="ml-auto inline-flex items-center gap-1 rounded-md border border-border px-2 py-1"
            >
              {refresh.isPending ? (
                <Loader2 className="size-[12px] animate-spin" />
              ) : (
                <RefreshCw className="size-[12px]" />
              )}
              Atualizar fila
            </button>
          </div>
          <ul className="mt-3 flex flex-col gap-2">
            {(rot.data?.items ?? []).map((i: any) => (
              <li key={i.key} className="rounded-md border border-border p-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">#{i.position}</span>
                  <span className="font-medium">{i.label}</span>
                  <span className="rounded bg-accent/20 px-1.5 py-0.5 text-[10px] uppercase">
                    {i.kind}
                  </span>
                  {i.active && (
                    <span className="inline-flex items-center gap-1 rounded bg-primary/20 px-1.5 py-0.5 text-[10px] text-primary">
                      <Loader2 className="size-[10px] animate-spin" /> ativo
                    </span>
                  )}
                  <span
                    className={`ml-auto ${i.available ? "text-primary" : "text-muted-foreground"}`}
                  >
                    {i.available ? "disponível" : `cooldown (${i.reason ?? "-"})`}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {i.provider} · {i.model} · rotações {i.rotations}
                </p>
              </li>
            ))}
            {!rot.data?.items?.length && (
              <li className="text-xs text-muted-foreground">Clique em “Atualizar fila”.</li>
            )}
          </ul>
        </Card>
      )}

      {tab === "jobs" && (
        <Card title="Jobs de áudio" icon={ListChecks}>
          <ul className="flex flex-col gap-2">
            {(jobs.data ?? []).map((j: any) => (
              <li key={j.id} className="rounded-md border border-border p-2.5 text-xs">
                <div className="flex items-center gap-2">
                  {j.status === "succeeded" ? (
                    <CircleCheck className="size-[13px] text-primary" />
                  ) : j.status === "failed" ? (
                    <CircleX className="size-[13px] text-destructive" />
                  ) : (
                    <Clock3 className="size-[13px] text-muted-foreground" />
                  )}
                  <span className="uppercase text-[10px]">{j.kind}</span>
                  <span className="truncate text-muted-foreground">{j.prompt}</span>
                  <span className="ml-auto text-muted-foreground">{j.latency_ms ?? 0}ms</span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {j.provider_slug ?? "-"} · {j.model ?? "-"} ·{" "}
                  {new Date(j.created_at).toLocaleString()}
                </p>
                {j.output_url && <audio src={j.output_url} controls className="mt-2 w-full" />}
                {j.error && <p className="mt-1 text-[11px] text-destructive">{j.error}</p>}
              </li>
            ))}
            {!jobs.data?.length && (
              <li className="text-xs text-muted-foreground">Nenhum job ainda.</li>
            )}
          </ul>
        </Card>
      )}

      {tab === "api" && (
        <Card title="API de voz para o n8n" icon={PlugZap}>
          <div className="flex flex-col gap-3 text-xs">
            <div className="rounded-md border border-border p-2.5">
              <p className="text-[11px] uppercase text-muted-foreground">Endpoint</p>
              <p className="mt-1 break-all font-mono text-[11px]">
                {base}/api/public/v1/audio/speech
              </p>
              <div className="mt-1.5">
                <Copy value={`${base}/api/public/v1/audio/speech`} />
              </div>
            </div>
            <pre className="overflow-x-auto rounded-md border border-border bg-background p-3 font-mono text-[11px]">
              {`# TTS normal
POST /api/public/v1/audio/speech
Authorization: Bearer <NEXUS_GATEWAY_TOKEN>
{ "input": "Olá, aqui é a Nexus", "voice": "Kore", "language": "pt" }

# Voz clonada (ID da aba "Vozes")
POST /api/public/v1/audio/speech
{ "input": "Texto na minha voz", "voice_id": "<ID_DA_VOZ>", "clone": true }

# Resposta
{ "kind": "tts", "url": "https://.../audio.mp3", "nexus": { "queue": "voice-queue", ... } }`}
            </pre>
            <p className="text-muted-foreground">
              A resposta traz a URL do áudio — no n8n use um nó <strong>HTTP Request</strong> (GET)
              na URL retornada para baixar o binário e anexar em e-mail, Telegram, WhatsApp etc.
            </p>
          </div>
        </Card>
      )}

      {tab === "tutorial" && (
        <Card title="Como clonar uma voz" icon={BookOpen}>
          <ol className="flex flex-col gap-2 text-xs text-muted-foreground">
            <li>
              <strong className="text-foreground">1. Grave a amostra.</strong> 6 a 30 segundos de
              fala limpa, sem música nem ruído, em WAV ou MP3 mono.
            </li>
            <li>
              <strong className="text-foreground">2. Cadastre a voz.</strong> Aba “Clonar voz” →
              informe nome, idioma e envie o arquivo. A amostra fica guardada com link privado.
            </li>
            <li>
              <strong className="text-foreground">3. Fale com ela.</strong> Ainda na aba “Clonar
              voz”, escolha a voz cadastrada, escreva o texto e gere. O motor XTTS v2 / Chatterbox
              faz a clonagem zero-shot.
            </li>
            <li>
              <strong className="text-foreground">4. Rotação automática.</strong> Se um modelo
              esgotar o limite diário, ele entra em cooldown, vai para o final da fila e o próximo
              assume — voltando sozinho quando o crédito renova.
            </li>
            <li>
              <strong className="text-foreground">5. Use no n8n.</strong> Aba “API / n8n”: envie
              <code> voice_id </code> com o ID mostrado na aba “Vozes”.
            </li>
            <li>
              <strong className="text-foreground">Dica de qualidade:</strong> quanto mais neutra e
              clara a amostra, melhor o clone. Evite falas gritadas ou com eco.
            </li>
          </ol>
        </Card>
      )}
    </div>
  );
}
