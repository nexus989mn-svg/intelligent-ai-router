// Clonagem de voz GRATUITA por Spaces do Hugging Face (sem DeepInfra).
// Chatterbox Multilingual (fala português) primeiro, F5-TTS como reserva.
// Os parâmetros são mapeados pelo NOME via /info do Gradio, então mudanças
// de ordem nos Spaces não quebram a chamada.
import { GradioSession } from "../mesh3d/gradio.server";
import { hfQuotaMessage, isHfQuotaError } from "../hf-quota";
import {
  LANG_NAMES_PT,
  REVIEW_MIN_SCORE,
  sttTarget,
  textSimilarity,
  transcribe,
} from "./voice-agents.server";

export const VOICE_CLONE_SPACES = [
  {
    id: "chatterbox-multilingual",
    base: "https://resembleai-chatterbox-multilingual-tts.hf.space",
    label: "Chatterbox Multilingual",
  },
  // F5-TTS só fala inglês e chinês: em outros idiomas sai "lendo" com sotaque, então fica de fora.
  {
    id: "f5-tts",
    base: "https://mrfakename-e2-f5-tts.hf.space",
    label: "F5-TTS",
    languages: ["en", "zh"],
  },
] as const satisfies readonly {
  id: string;
  base: string;
  label: string;
  languages?: readonly string[];
}[];

/** Ajustes padrão do Chatterbox, mais naturais que os do Space (0.5 / 0.5). */
export const CLONE_DEFAULTS = { exaggeration: 0.6, cfg: 0.3 } as const;
/** O Chatterbox lê no máximo 300 caracteres por chamada; textos maiores são divididos. */
export const CLONE_CHUNK_CHARS = 280;
/** Amostra ideal para clonagem: 10–15 s. */
export const CLONE_SAMPLE_SECONDS = 12;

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
    /* sem tabela: segue só com env */
  }
  out.push(null); // anônimo por último (cota menor)
  return out;
}

/** Decide o valor de cada parâmetro do endpoint pelo nome. */
export function buildArgs(
  params: ParamInfo[],
  v: {
    text: string;
    audio: unknown;
    language: string;
    exaggeration?: number;
    cfg?: number;
    seed?: number;
  },
) {
  return params.map((p) => {
    const name = `${p.parameter_name ?? ""} ${p.label ?? ""}`.toLowerCase();
    const isFile =
      /audio|file/i.test(String(p.component ?? "")) ||
      /filepath|FileData/i.test(JSON.stringify(p.type ?? ""));
    if (isFile && /(ref|prompt|audio|voice|speaker|sample)/.test(name)) return v.audio;
    if (!isFile && /exaggerat/.test(name) && v.exaggeration != null) return v.exaggeration;
    if (!isFile && /(cfg|pace)/.test(name) && v.cfg != null) return v.cfg;
    if (!isFile && /seed/.test(name) && v.seed != null) return v.seed;
    if (/(language|lang)/.test(name)) return v.language;
    if (/(ref_text|reference text|ref text|transcri)/.test(name)) return "";
    const comp = String(p.component ?? "").toLowerCase();
    const isControl = /slider|number|checkbox|dropdown|radio/.test(comp);
    if (
      !isFile &&
      !isControl &&
      (/text/.test(name) || (comp === "textbox" && /(gen|input|prompt)/.test(name)))
    )
      return v.text;
    return p.parameter_has_default ? p.parameter_default : null;
  });
}

/** Divide o texto em pedaços de até `max` caracteres, respeitando frases e vírgulas. */
export function splitForClone(text: string, max = CLONE_CHUNK_CHARS): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  if (clean.length <= max) return [clean];
  const pieces: string[] = [];
  const pushLong = (t: string) => {
    // frase longa demais: quebra por vírgula/ponto e vírgula, depois por palavras
    const parts = t.split(/(?<=[,;:])\s+/);
    let cur = "";
    for (const part of parts) {
      if (part.length > max) {
        if (cur) (pieces.push(cur), (cur = ""));
        let w = "";
        for (const word of part.split(" ")) {
          if ((w + " " + word).trim().length > max) {
            if (w) pieces.push(w);
            w = word.slice(0, max);
          } else w = (w + " " + word).trim();
        }
        if (w) pieces.push(w);
      } else if ((cur + " " + part).trim().length > max) {
        pieces.push(cur);
        cur = part;
      } else cur = (cur + " " + part).trim();
    }
    if (cur) pieces.push(cur);
  };
  const sentences = clean.split(/(?<=[.!?…])\s+/);
  let cur = "";
  for (const sent of sentences) {
    if (sent.length > max) {
      if (cur) (pieces.push(cur), (cur = ""));
      pushLong(sent);
    } else if ((cur + " " + sent).trim().length > max) {
      pieces.push(cur);
      cur = sent;
    } else cur = (cur + " " + sent).trim();
  }
  if (cur) pieces.push(cur);
  return pieces;
}

/** Semente fixa por voz: o mesmo texto sai igual em toda geração. */
export function seedFor(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return (Math.abs(h) % 999_983) + 1;
}

type WavInfo = {
  channels: number;
  rate: number;
  bits: number;
  format: number;
  dataStart: number;
  dataLen: number;
};

export function parseWav(b: Uint8Array): WavInfo | null {
  if (b.length < 44) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const tag = (o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let o = 12;
  let fmt: Omit<WavInfo, "dataStart" | "dataLen"> | null = null;
  while (o + 8 <= b.length) {
    const id = tag(o);
    const size = dv.getUint32(o + 4, true);
    if (id === "fmt ") {
      fmt = {
        format: dv.getUint16(o + 8, true),
        channels: dv.getUint16(o + 10, true),
        rate: dv.getUint32(o + 12, true),
        bits: dv.getUint16(o + 22, true),
      };
    } else if (id === "data" && fmt) {
      const len = Math.min(size, b.length - (o + 8));
      return { ...fmt, dataStart: o + 8, dataLen: len };
    }
    o += 8 + size + (size % 2);
  }
  return null;
}

function buildWav(info: Omit<WavInfo, "dataStart" | "dataLen">, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(44 + data.length);
  const dv = new DataView(out.buffer);
  const w = (o: number, t: string) => [...t].forEach((c, i) => (out[o + i] = c.charCodeAt(0)));
  const block = info.channels * (info.bits / 8);
  w(0, "RIFF");
  dv.setUint32(4, 36 + data.length, true);
  w(8, "WAVE");
  w(12, "fmt ");
  dv.setUint32(16, 16, true);
  dv.setUint16(20, info.format, true);
  dv.setUint16(22, info.channels, true);
  dv.setUint32(24, info.rate, true);
  dv.setUint32(28, info.rate * block, true);
  dv.setUint16(32, block, true);
  dv.setUint16(34, info.bits, true);
  w(36, "data");
  dv.setUint32(40, data.length, true);
  out.set(data, 44);
  return out;
}

/** Corta um WAV PCM para no máximo `seconds`. Outros formatos voltam como estão. */
export function trimWav(b: Uint8Array, seconds: number): Uint8Array {
  const info = parseWav(b);
  if (!info || info.format !== 1) return b;
  const block = info.channels * (info.bits / 8);
  const max = Math.floor(seconds * info.rate) * block;
  if (info.dataLen <= max) return b;
  return buildWav(info, b.subarray(info.dataStart, info.dataStart + max));
}

/** Junta vários WAV PCM do mesmo formato, com uma pausa curta entre eles. */
export function concatWav(parts: Uint8Array[], gapSeconds = 0.2): Uint8Array {
  if (parts.length === 1) return parts[0];
  const infos = parts.map(parseWav);
  const first = infos[0];
  if (
    !first ||
    infos.some(
      (i) =>
        !i ||
        i.format !== first.format ||
        i.channels !== first.channels ||
        i.rate !== first.rate ||
        i.bits !== first.bits,
    )
  )
    throw new Error("áudios em formatos diferentes, não deu para juntar");
  const block = first.channels * (first.bits / 8);
  const gap = new Uint8Array(Math.floor(gapSeconds * first.rate) * block);
  const chunks: Uint8Array[] = [];
  parts.forEach((p, i) => {
    const inf = infos[i]!;
    if (i) chunks.push(gap);
    chunks.push(p.subarray(inf.dataStart, inf.dataStart + inf.dataLen));
  });
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const data = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) (data.set(c, off), (off += c.length));
  return buildWav(first, data);
}

/**
 * Lista de parâmetros do Space. No Gradio 5 a rota é /gradio_api/info e o
 * endereço antigo /info devolve a página HTML (status 200), então cada
 * resposta é conferida antes de ser lida como JSON.
 */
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
  for (const n of prefer)
    if (named[n]) return { name: n.slice(1), params: named[n].parameters ?? [] };
  const any = Object.entries(named).find(([, e]: any) =>
    (e.parameters ?? []).some((p: ParamInfo) => /audio/i.test(String(p.component))),
  );
  return any ? { name: any[0].slice(1), params: (any[1] as any).parameters ?? [] } : null;
}

export async function cloneVoiceViaSpaces(
  admin: any,
  input: {
    text: string;
    sampleUrl: string;
    language?: string;
    exaggeration?: number;
    cfg?: number;
  },
): Promise<
  | { ok: true; bytes: Uint8Array; mime: string; model: string; notes: string[] }
  | { ok: false; error: string }
> {
  const sample = await fetch(input.sampleUrl);
  if (!sample.ok) return { ok: false, error: `amostra inacessível (${sample.status})` };
  const rawSample = new Uint8Array(await sample.arrayBuffer());
  // Só os primeiros ~12 s da amostra: é o tamanho com que o Chatterbox clona melhor.
  const sampleBytes = trimWav(rawSample, CLONE_SAMPLE_SECONDS);
  const sampleMime = sample.headers.get("content-type") || "audio/wav";
  const language = (input.language ?? "pt").slice(0, 2).toLowerCase();
  const chunks = splitForClone(input.text);
  if (!chunks.length) return { ok: false, error: "texto vazio" };
  const seed = seedFor(input.sampleUrl.split("?")[0]);
  const exaggeration = clamp(input.exaggeration ?? CLONE_DEFAULTS.exaggeration, 0.25, 2);
  let cfg = clamp(input.cfg ?? CLONE_DEFAULTS.cfg, 0, 1);
  const errors: string[] = [];
  const notes: string[] = [];

  // Agente de idioma (Groq, grátis): amostra em outro idioma passa o sotaque para a fala,
  // então o cfg vai a 0 — fica um pouco menos parecido, mas sem sotaque.
  const stt = await sttTarget(admin);
  if (stt) {
    try {
      const heard = await transcribe(
        stt.key,
        sampleBytes,
        sampleMime,
        undefined,
        stt.model,
        stt.url,
      );
      if (heard.language && heard.language !== language && cfg > 0) {
        cfg = 0;
        notes.push(
          `Amostra em ${LANG_NAMES_PT[heard.language] ?? heard.language}: ajustei para tirar o sotaque.`,
        );
      }
    } catch {
      /* agente opcional */
    }
  } else {
    notes.push(
      "Sem transcrição configurada (Groq ou OmniRoute): agentes de idioma e revisão desligados.",
    );
  }

  const spaces = VOICE_CLONE_SPACES.filter(
    (sp) => !("languages" in sp) || (sp.languages as readonly string[]).includes(language),
  );
  for (const space of spaces) {
    for (const token of await hfTokens(admin)) {
      try {
        const g = new GradioSession(space.base, token);
        await g.init();
        const info = await apiInfo(g, space.base, token);
        const ep = pickEndpoint(info);
        if (!ep || !g.has(ep.name)) throw new Error("endpoint de clonagem não encontrado");
        const up = await g.upload(
          sampleBytes,
          sampleMime,
          sampleMime.includes("wav") ? "voz.wav" : "voz.audio",
        );
        const file = { ...up, meta: { _type: "gradio.FileData" } };
        const parts: Uint8Array[] = [];
        let mime = "audio/wav";
        const genChunk = async (chunk: string, chunkSeed: number, exag: number) => {
          const args = buildArgs(ep.params, {
            text: chunk,
            audio: file,
            language,
            exaggeration: exag,
            cfg,
            seed: chunkSeed,
          });
          const out = await g.run(ep.name, args, 240_000);
          const first = out.find(
            (o: any) => o && (typeof o === "object" ? o.url || o.path || o.value?.path : false),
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
          return { bytes, mime: audio.headers.get("content-type") || "audio/wav" };
        };
        // Agente revisor (Groq, grátis): ouve cada parte e compara com o texto pedido.
        const review = async (chunk: string, bytes: Uint8Array, m: string) => {
          if (!stt) return null;
          try {
            const heard = await transcribe(stt.key, bytes, m, language, stt.model, stt.url);
            return textSimilarity(chunk, heard.text);
          } catch {
            return null;
          }
        };
        for (const [i, chunk] of chunks.entries()) {
          let best = await genChunk(chunk, seed, exaggeration);
          const score = await review(chunk, best.bytes, best.mime);
          if (score != null && score < REVIEW_MIN_SCORE) {
            // Refaz só esta parte, uma vez, com outra semente e menos exagero.
            try {
              const retry = await genChunk(chunk, seed + 7, Math.max(0.3, exaggeration - 0.1));
              const score2 = await review(chunk, retry.bytes, retry.mime);
              if (score2 != null && score2 > score) {
                best = retry;
                notes.push(
                  `Parte ${i + 1} refeita pelo revisor (${Math.round(score * 100)}% → ${Math.round(score2 * 100)}%).`,
                );
              } else notes.push(`Parte ${i + 1} conferida: a primeira versão era a melhor.`);
            } catch (e: any) {
              if (isHfQuotaError(String(e?.message ?? e)))
                notes.push(`Parte ${i + 1}: sem cota para refazer, mantive a primeira versão.`);
            }
          }
          mime = best.mime;
          parts.push(best.bytes);
        }
        return {
          ok: true,
          bytes: concatWav(parts),
          mime: parts.length > 1 ? "audio/wav" : mime,
          model: `hf-space/${space.id}`,
          notes,
        };
      } catch (e: any) {
        const msg = String(e?.message ?? e).slice(0, 300);
        errors.push(`${space.label}: ${msg}`);
        // Erro de cota pede outra chave; outros erros pulam para o próximo Space.
        if (!/quota|gpu|429|exceeded|too many/i.test(msg)) break;
      }
    }
  }
  const joined = errors.join(" | ") || "nenhum Space respondeu";
  if (errors.length && errors.every((e) => isHfQuotaError(e)))
    return { ok: false, error: `${hfQuotaMessage(joined)} (${joined})` };
  return { ok: false, error: joined };
}

function clamp(n: number, lo: number, hi: number) {
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
}
