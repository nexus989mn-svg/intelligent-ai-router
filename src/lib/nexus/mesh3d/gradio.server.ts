// Cliente mínimo do protocolo de fila do Gradio (Spaces gratuitos do Hugging Face).
// Mantém uma única sessão por geração para que estados internos do Space sejam preservados.
export type GradioFile = { path: string; url?: string; orig_name?: string };

export const MESH3D_SPACES = {
  trellis2: "https://microsoft-trellis-2.hf.space",
  hunyuan21: "https://tencent-hunyuan3d-2-1.hf.space",
  hunyuan20: "https://tencent-hunyuan3d-2.hf.space",
  hunyuan2mini: "https://tencent-hunyuan3d-2mini-turbo.hf.space",
} as const;

export const ALLOWED_FILE_HOSTS = Object.values(MESH3D_SPACES).map((u) => new URL(u).host);

export class GradioSession {
  private prefix = "";
  private index = new Map<string, number>();
  private session = crypto.randomUUID().replace(/-/g, "").slice(0, 11);
  constructor(
    public base: string,
    private token?: string | null,
  ) {}

  private headers(extra: Record<string, string> = {}) {
    return { ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}), ...extra };
  }

  async init() {
    const r = await fetch(`${this.base}/config`, { headers: this.headers() });
    if (!r.ok) throw new Error(`space_unavailable_${r.status}`);
    const cfg: any = await r.json();
    this.prefix = cfg.api_prefix && cfg.api_prefix !== "/" ? cfg.api_prefix : "";
    (cfg.dependencies ?? []).forEach(
      (d: any, i: number) => d?.api_name && this.index.set(d.api_name, d.id ?? i),
    );
  }

  async upload(bytes: Uint8Array, mime: string, name: string): Promise<GradioFile> {
    const fd = new FormData();
    fd.append("files", new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime }), name);
    const r = await fetch(`${this.base}${this.prefix}/upload`, {
      method: "POST",
      headers: this.headers(),
      body: fd,
    });
    if (!r.ok) throw new Error(`upload_failed_${r.status}`);
    const [path] = (await r.json()) as string[];
    return { path };
  }

  has(apiName: string) {
    return this.index.has(apiName);
  }

  fileUrl(path: string) {
    return `${this.base}${this.prefix}/file=${path}`;
  }

  async run(apiName: string, data: unknown[], timeoutMs = 280_000): Promise<any[]> {
    const fn = this.index.get(apiName);
    if (fn === undefined) throw new Error(`endpoint_missing_${apiName}`);
    const join = await fetch(`${this.base}${this.prefix}/queue/join`, {
      method: "POST",
      headers: this.headers({ "content-type": "application/json" }),
      body: JSON.stringify({
        data,
        fn_index: fn,
        session_hash: this.session,
        event_data: null,
        trigger_id: null,
      }),
    });
    if (!join.ok) throw new Error(`queue_join_${join.status}`);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const s = await fetch(`${this.base}${this.prefix}/queue/data?session_hash=${this.session}`, {
        headers: this.headers({ accept: "text/event-stream" }),
        signal: ctrl.signal,
      });
      if (!s.ok || !s.body) throw new Error(`queue_stream_${s.status}`);
      const reader = s.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith("data:")) continue;
          let msg: any;
          try {
            msg = JSON.parse(line.slice(5));
          } catch {
            continue;
          }
          if (msg.msg === "process_completed") {
            reader.cancel().catch(() => {});
            if (!msg.success) {
              const e = msg.output?.error;
              throw new Error(e ? String(e).slice(0, 300) : "gpu_quota_or_space_error");
            }
            return msg.output?.data ?? [];
          }
        }
      }
      throw new Error("stream_closed");
    } finally {
      clearTimeout(timer);
    }
  }
}

export function pickFiles(out: any[]): GradioFile[] {
  return out
    .map((o) => (o && typeof o === "object" ? (o.value ?? o) : null))
    .filter((v) => v && typeof v.path === "string") as GradioFile[];
}

// TRELLIS.2 (Microsoft, gratuito): foto → modelo 3D já texturizado num passo só (estilo Meshy).
// Tudo roda na mesma sessão: o estado gerado em image_to_3d fica no servidor do Space e é usado por extract_glb.
export async function runTrellis2(
  g: GradioSession,
  img: unknown,
  opts: {
    seed?: number;
    resolution: "512" | "1024" | "1536";
    steps: number;
    faces: number;
    texture: number;
  },
) {
  try {
    await g.run("start_session", [], 30_000);
  } catch {
    /* opcional */
  }
  const pre = await g.run("preprocess_image", [img], 90_000);
  const clean = pre[0] ?? img;
  const st = opts.steps;
  // Versão atual do Space: uma única chamada gera e já devolve o GLB texturizado.
  if (g.has("generate_glb") && !g.has("image_to_3d")) {
    const faces = Math.min(500_000, Math.max(100_000, Math.round(opts.faces)));
    const tex = Math.min(4096, Math.max(1024, Math.round(opts.texture)));
    const out = await g.run(
      "generate_glb",
      [
        clean,
        opts.seed ?? 0,
        opts.resolution,
        7.5,
        0.7,
        st,
        5.0,
        7.5,
        0.5,
        st,
        3.0,
        1.0,
        0.0,
        st,
        3.0,
        faces,
        tex,
      ],
      300_000,
    );
    return pickFiles(out);
  }
  await g.run(
    "image_to_3d",
    [
      clean,
      opts.seed ?? 0,
      opts.resolution,
      7.5,
      0.7,
      st,
      5.0,
      7.5,
      0.5,
      st,
      3.0,
      1.0,
      0.0,
      st,
      3.0,
    ],
    280_000,
  );
  const out = await g.run("extract_glb", [null, opts.faces, opts.texture], 240_000);
  return pickFiles(out);
}
