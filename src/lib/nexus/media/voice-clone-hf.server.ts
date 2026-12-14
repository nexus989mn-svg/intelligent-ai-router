import { GradioSession } from "../mesh3d/gradio.server";

export const VOICE_CLONE_SPACES = [
  {
    id: "chatterbox-multilingual",
    base: "https://resembleai-chatterbox-multilingual-tts.hf.space",
    label: "Chatterbox Multilingual",
  },
  { id: "f5-tts", base: "https://mrfakename-e2-f5-tts.hf.space", label: "F5-TTS" },
] as const;

type ParamInfo = {
  label?: string;
  parameter_name?: string;
  parameter_has_default?: boolean;
  parameter_default?: unknown;
  type?: any;
  component?: string;
};

async function hfTokens(admin: any): Promise<(string | null)[]> {
  const out: (string | null)[] = [];
  const seen = new Set<string>();
  const add = (t?: string | null) => {
    const v = t?.trim();
    if (v && !seen.has(v)) {
      seen.add(v);
      out.push(v);
    }
  };

  add(process.env.HUGGINGFACE_API_KEY || process.env.HF_TOKEN || process.env.HUGGINGFACE_TOKEN);

  try {
    const { data } = await admin
      .from("providers")
      .select("secret_name")
      .or("slug.ilike.%hug%,name.ilike.%hug%,base_url.ilike.%huggingface%");

    for (const r of data ?? []) {
      const s = String(r.secret_name ?? "").trim();
      add(/^hf_[A-Za-z0-9]{20,}$/.test(s) ? s : process.env[s]);
    }
  } catch {
    // Sem tabela: segue somente com env.
  }

  out.push(null);
  return out;
}

export function buildArgs(
  params: ParamInfo[],
  v: { text: string; audio: unknown; language: string },
) {
  return params.map((p) => {
    const name = `${p.parameter_name ?? ""} ${p.label ?? ""}`.toLowerCase();
    const isFile =
      /audio|file/i.test(String(p.component ?? "")) ||
      /filepath|FileData/i.test(JSON.stringify(p.type ?? ""));

    if (isFile && /(ref|prompt|audio|voice|speaker|sample)/.test(name)) return v.audio;
    if (/(language|lang)/.test(name)) return v.language;
    if (/(ref_text|reference text|ref text|transcri)/.test(name)) return "";

    const comp = String(p.component ?? "").toLowerCase();
    const isControl = /slider|number|checkbox|dropdown|radio/.test(comp);

    if (
      !isFile &&
      !isControl &&
      (/text/.test(name) || (comp === "textbox" && /(gen|input|prompt)/.test(name)))
    ) {
      return v.text;
    }

    return p.parameter_has_default ? p.parameter_default : null;
  });
}

export async function apiInfo(g: GradioSession, base: string, token: string | null) {
  const prefix = String((g as any).prefix ?? "");
  const paths = [...new Set([`${prefix}/info`, "/gradio_api/info", "/info"])];
  const tried: string[] = [];

  for (const p of paths) {
    try {
      const r = await fetch(`${base}${p}`, {
        headers: {
          accept: "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      const body = await r.text();

      if (!r.ok) {
        tried.push(`${p} ${r.status}`);
        continue;
      }

      const t = body.trim();

      if (!t.startsWith("{")) {
        tried.push(`${p} devolveu página, não dados`);
        continue;
      }

      return JSON.parse(t);
    } catch (e: any) {
      tried.push(`${p} ${String(e?.message ?? e).slice(0, 60)}`);
    }
  }

  throw new Error(`lista de parâmetros indisponível (${tried.join("; ")})`);
}

function pickEndpoint(info: any): { name: string; params: ParamInfo[] } | null {
  const named = info?.named_endpoints ?? {};
  const prefer = ["/generate_tts_audio", "/basic_tts", "/generate", "/infer", "/predict"];

  for (const n of prefer) {
    if (named[n]) {
      return { name: n.slice(1), params: named[n].parameters ?? [] };
    }
  }

  const any = Object.entries(named).find(([, e]: any) =>
    (e.parameters ?? []).some((p: ParamInfo) => /audio/i.test(String(p.component))),
  );

  return any
    ? { name: any[0].slice(1), params: (any[1] as any).parameters ?? [] }
    : null;
}

export async function cloneVoiceViaSpaces(
  admin: any,
  input: { text: string; sampleUrl: string; language?: string },
): Promise<
  { ok: true; bytes: Uint8Array; mime: string; model: string } | { ok: false; error: string }
> {
  const sample = await fetch(input.sampleUrl);

  if (!sample.ok) {
    return { ok: false, error: `amostra inacessível (${sample.status})` };
  }

  const sampleBytes = new Uint8Array(await sample.arrayBuffer());
  const sampleMime = sample.headers.get("content-type") || "audio/wav";
  const language = (input.language ?? "pt").slice(0, 2).toLowerCase();
  const errors: string[] = [];

  for (const space of VOICE_CLONE_SPACES) {
    for (const token of await hfTokens(admin)) {
      try {
        const g = new GradioSession(space.base, token);
        await g.init();

        const info = await apiInfo(g, space.base, token);
        const ep = pickEndpoint(info);

        if (!ep || !g.has(ep.name)) {
          throw new Error("endpoint de clonagem não encontrado");
        }

        const up = await g.upload(
          sampleBytes,
          sampleMime,
          sampleMime.includes("wav") ? "voz.wav" : "voz.audio",
        );

        const file = { ...up, meta: { _type: "gradio.FileData" } };

        const args = buildArgs(ep.params, {
          text: input.text.slice(0, 1200),
          audio: file,
          language,
        });

        const out = await g.run(ep.name, args, 240_000);

        const first = out.find(
          (o: any) =>
            o && (typeof o === "object" ? o.url || o.path || o.value?.path : false),
        ) as any;

        const fileOut = first?.value ?? first;
        const url = fileOut?.url ?? (fileOut?.path ? g.fileUrl(fileOut.path) : null);

        if (!url) throw new Error("Space não devolveu áudio");

        const audio = await fetch(url, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });

        if (!audio.ok) throw new Error(`download_${audio.status}`);

        const bytes = new Uint8Array(await audio.arrayBuffer());

        if (bytes.length < 2000) throw new Error("áudio vazio");

        return {
          ok: true,
          bytes,
          mime: audio.headers.get("content-type") || "audio/wav",
          model: `hf-space/${space.id}`,
        };
      } catch (e: any) {
        const msg = String(e?.message ?? e).slice(0, 160);
        errors.push(`${space.label}: ${msg}`);

        if (!/quota|gpu|429|exceeded|too many/i.test(msg)) break;
      }
    }
  }

  return {
    ok: false,
    error: errors.join(" | ") || "nenhum Space respondeu",
  };
}
